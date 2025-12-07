import cron from 'node-cron';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Executa todo dia às 6h da manhã
 * Verifica equipamentos com calibração vencida ou próxima de vencer
 * Cria alertas, tarefas e Ordens de Serviço automáticas
 */
export function startCalibrationAlerts() {
  // 6h da manhã
  cron.schedule('25 19 * * *', async () => {
    console.log('🔬 Verificando calibrações vencidas/próximas...');

    const now = new Date();
    
    // Daqui 30 dias
    const alertDate = new Date();
    alertDate.setDate(alertDate.getDate() + 30);

    try {
      // BUSCA: Equipamentos com calibração vencida ou próxima (sem null)
      const equipmentsToAlert = await prisma.equipment.findMany({
        where: {
          AND: [
            {
              proximaCalibracao: {
                not: null // Garantir que tem data de calibração
              }
            },
            {
              proximaCalibracao: {
                lte: alertDate // Vence até 30 dias a partir de hoje
              }
            }
          ]
        },
        include: {
          client: {
            include: {
              leads: {
                where: { status: 'CONTACTED' },
                take: 1
              }
            }
          }
        }
      });

      console.log(`📊 Encontrados ${equipmentsToAlert.length} equipamentos`);

      for (const equipment of equipmentsToAlert) {
        try {
          // Validar se equipamento tem data válida
          if (!equipment.proximaCalibracao) {
            console.warn(`⚠️ Equipamento ${equipment.id} sem proximaCalibracao`);
            continue;
          }

          const diasAteVencimento = Math.floor(
            (equipment.proximaCalibracao.getTime() - now.getTime()) / 
            (1000 * 60 * 60 * 24)
          );

          // Determinar tipo de alerta
          let alertType = 'CALIBRACAO_PROXIMA';
          let priority = 'MEDIA';
          let typeAction = 'CONTATO_CALIBRACAO';

          if (diasAteVencimento <= 0) {
            alertType = 'CALIBRACAO_VENCIDA';
            priority = 'ALTA';
            typeAction = 'URGENTE_CALIBRACAO';
          } else if (diasAteVencimento <= 7) {
            priority = 'ALTA';
          }

          // Determinar vendedor responsável e lead
          let vendorId = null;
          let leadId = null;
          
          // PASSO 1: Verificar se já existe lead com vendedor atribuído
          if (equipment.client.leads && equipment.client.leads.length > 0) {
            leadId = equipment.client.leads[0].id;
            vendorId = equipment.client.leads[0].assignedTo;
            console.log(`  ✓ Lead existente encontrado: ${leadId}, vendedor: ${vendorId}`);
          }
          
          // PASSO 2: Se não tem lead, criar um automaticamente
          if (!leadId) {
            console.log(`  → Criando lead automático para equipamento ${equipment.id}`);
            
            // Buscar primeiro vendedor disponível (SALES)
            const firstVendor = await prisma.user.findFirst({
              where: { role: 'SALES' },
              select: { id: true }
            });

            if (!firstVendor) {
              console.warn(`⚠️ Nenhum vendedor SALES cadastrado no sistema`);
              continue;
            }

            vendorId = firstVendor.id;

            // Criar lead automático
            const newLead = await prisma.lead.create({
              data: {
                company: equipment.client.name,
                email: equipment.client.email,
                phone: equipment.client.phone,
                status: 'CONTACTED',
                origem: 'AUTO_EQUIPMENT_CALIBRATION',
                segmento: equipment.client.segmento,
                score: 70,
                scoreBand: 'media',
                nextActionType: typeAction,
                client: {
                  connect: { id: equipment.clientId }
                },
                owner: {
                  connect: { id: vendorId }
                }
              }
            });

            leadId = newLead.id;
            console.log(`  ✓ Lead criado automaticamente: ${leadId}`);
          }

          // PASSO 3: Criar Alert
          const alert = await prisma.alert.create({
            data: {
              userId: vendorId,
              type: alertType,
              title: `🔬 Calibração ${diasAteVencimento <= 0 ? 'VENCIDA' : 'próxima'} - ${equipment.name}`,
              message: 
                `Equipamento: ${equipment.name} (Serial: ${equipment.serial})\n` +
                `Cliente: ${equipment.client.name}\n` +
                `Data: ${equipment.proximaCalibracao.toLocaleDateString('pt-BR')}\n` +
                `Status: ${diasAteVencimento <= 0 ? '❌ VENCIDA' : `⚠️ Vence em ${diasAteVencimento} dias`}`,
              metadata: {
                equipmentId: equipment.id,
                clientId: equipment.clientId,
                diasAteVencimento,
                proximaCalibracao: equipment.proximaCalibracao.toISOString()
              }
            }
          });

          console.log(`  ✅ Alerta criado: ${alert.id}`);

          // PASSO 4: Criar Task
          if (leadId && vendorId) {
            const task = await prisma.task.create({
              data: {
                vendorId,
                type: typeAction,
                priority,
                leadId,
                title: `[${alertType}] ${equipment.name} - ${equipment.client.name}`,
                description:
                  `Serial: ${equipment.serial}\n` +
                  `Última Calibração: ${equipment.ultimaCalibracao?.toLocaleDateString('pt-BR') || 'N/A'}\n` +
                  `Próxima: ${equipment.proximaCalibracao.toLocaleDateString('pt-BR')}\n` +
                  `Dias até vencimento: ${diasAteVencimento}`,
                status: 'TODO',
                autoCreated: true
              }
            });
            
            console.log(`  ✅ Task criada: ${task.id}`);
          }

          // 🆕 PASSO 5: Criar Ordem de Serviço (OS) automática
          console.log(`  → Criando OS automática para calibração...`);
          
          // Gerar número único para OS
          const lastOS = await prisma.orderService.findFirst({
            orderBy: { number: 'desc' },
            select: { number: true }
          });

          const nextOSNumber = lastOS 
            ? (parseInt(lastOS.number) + 1).toString().padStart(6, '0')
            : '000001';

          const orderService = await prisma.orderService.create({
            data: {
              number: nextOSNumber,
              status: 'PENDING', // Status pendente até confirmação
              description: `Calibração de ${equipment.name} (Serial: ${equipment.serial})`,
              entryCondition: `Equipamento com calibração ${diasAteVencimento <= 0 ? 'vencida' : 'próxima de vencer'}`,
              client: {
                connect: { id: equipment.clientId }
              },
              equipment: {
                connect: { id: equipment.id }
              },
              // Atribuir ao mesmo vendedor (técnico pode ser definido depois)
              technician: {
                connect: { id: vendorId }
              },
              // SLA: 7 dias para agendar
              slaDeadline: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
            }
          });

          console.log(`  ✅ OS criada: ${orderService.id} (Nº ${orderService.number})`);

        } catch (equipError) {
          console.error(
            `❌ Erro ao processar equipamento ${equipment.id}:`,
            equipError.message
          );
        }
      }

      console.log('✅ Verificação de calibrações concluída!');
    } catch (error) {
      console.error('❌ Erro no job de calibrações:', error);
    }
  });
}