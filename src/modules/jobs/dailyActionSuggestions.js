import cron from 'node-cron';
import { scoreLeadWithAI } from '../services/leadScoring.js';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Executa todo dia às 8h
 * Sugere próximas ações para leads em prospecção
 */
export function startDailyActionSuggestions() {
  cron.schedule('25 19 * * *', async () => {
    console.log('🔔 Iniciando sugestão de ações diárias...');

    try {
      // ✅ CORRIGIDO: usar os status corretos do seu schema
      const leads = await prisma.lead.findMany({
        where: {
          status: {
            in: ['NEW', 'CONTACTED', 'NEGOTIATION', 'PROPOSAL']
          },
          assignedTo: { not: null } // ← só processa leads com vendedor
        },
        include: { owner: true }
      });

      console.log(`📊 Encontrados ${leads.length} leads para processar`);

      for (const lead of leads) {
        try {
          // ✅ CORRIGIDO: usar 'lead' em vez de 'testLead'
          const scoreResult = await scoreLeadWithAI({
            company: lead.company,
            email: lead.email,
            phone: lead.phone,
            segmento: lead.segmento,
            origem: lead.origem,
            ticketPotencial: lead.ticketPotencial || 0,
            score: lead.score,
            contactCount: lead.contactCount || 0
          });

          // ✅ CORRIGIDO: usar assignedTo em vez de ownerId
          await prisma.lead.update({
            where: { id: lead.id },
            data: {
              score: scoreResult.score,
              scoreBand: scoreResult.band,
              scoreReason: scoreResult.reason,
              nextActionType: scoreResult.nextAction || 'FOLLOW_UP'
            }
          });

          // ✅ CORRIGIDO: garantir que vendedor existe antes de criar task
          if (lead.assignedTo) {
            await prisma.task.create({
              data: {
                vendorId: lead.assignedTo, // ← usa assignedTo
                type: scoreResult.nextAction || 'FOLLOW_UP',
                priority: scoreResult.score >= 80 ? 'ALTA' : scoreResult.score >= 60 ? 'MEDIA' : 'BAIXA',
                leadId: lead.id,
                title: `[IA] ${mapActionToTitle(scoreResult.nextAction)} - ${lead.company}`,
                description: `Score: ${scoreResult.score} | Band: ${scoreResult.band}\n${scoreResult.reason}`,
                status: 'TODO',
                autoCreated: true,
                createdAt: new Date()
              }
            });
          }

          console.log(`✅ Lead ${lead.id} (${lead.company}) processado`);
        } catch (leadError) {
          console.error(`❌ Erro ao processar lead ${lead.id}:`, leadError.message);
        }
      }

      console.log('✅ Sugestões de ações concluídas!');
    } catch (error) {
      console.error('❌ Erro ao executar sugestões diárias:', error.message);
    }
  });
}

function mapActionToTitle(action) {
  const map = {
    'LIGAR': '📞 Ligar',
    'EMAIL': '📧 Enviar Email',
    'PROPOSTA': '📄 Enviar Proposta',
    'FOLLOW_UP': '📅 Follow-up',
    'REVISAO': '🔍 Revisão'
  };
  return map[action] || action;
}
