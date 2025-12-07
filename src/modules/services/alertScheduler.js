import cron from 'node-cron';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Calcula o score band baseado no score
 */
function getScoreBand(score) {
  if (score >= 70) return 'QUENTE';
  if (score >= 40) return 'MORNO';
  return 'FRIO';
}

/**
 * Busca sugestões diárias e cria alertas
 */
export async function generateDailyAlerts() {
  try {
    console.log('📋 Gerando alertas diários...');

    // Busca todos os usuários ativos
    const users = await prisma.user.findMany({
      where: { active: true },
      include: {
        leads: {
          where: {
            status: { not: 'WON' },
            assignedTo: { not: null },
          },
          include: {
            interactions: {
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
          },
        },
      },
    });

    for (const user of users) {
      // Agrupa leads por score band
      const byScoreBand = {
        QUENTE: user.leads.filter((l) => getScoreBand(l.score || 0) === 'QUENTE').length,
        MORNO: user.leads.filter((l) => getScoreBand(l.score || 0) === 'MORNO').length,
        FRIO: user.leads.filter((l) => getScoreBand(l.score || 0) === 'FRIO').length,
      };

      const totalHotLeads = byScoreBand.QUENTE;

      if (totalHotLeads === 0) continue; // Skip se não há leads quentes

      // Cria o alerta
      const alert = await prisma.alert.create({
        data: {
          userId: user.id,
          type: 'DAILY_SUGGESTIONS',
          title: `🔥 ${totalHotLeads} Leads Quentes Aguardando Ação!`,
          message: `Você tem ${totalHotLeads} leads com alta probabilidade de conversão. Recomendamos ação nos próximos 2 dias.`,
          metadata: {
            byScoreBand,
            totalLeads: user.leads.length,
            suggestedLeads: user.leads
              .filter((l) => getScoreBand(l.score || 0) === 'QUENTE')
              .slice(0, 5)
              .map((l) => ({
                id: l.id,
                company: l.company,
                score: l.score,
              })),
          },
          read: false,
        },
      });

      console.log(`✅ Alerta criado para ${user.email}: ${alert.id}`);

      // Se o usuário tem WebSocket ativo, envia notificação push em tempo real
      if (user.notificationTokens && user.notificationTokens.length > 0) {
        await sendPushNotification(user.id, alert);
      }
    }

    console.log('✅ Alertas diários gerados com sucesso!');
  } catch (error) {
    console.error('❌ Erro ao gerar alertas:', error);
  }
}

/**
 * Envia notificação push em tempo real
 */
async function sendPushNotification(userId, alert) {
  try {
    // Se você usa Firebase Cloud Messaging ou similar
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { notificationTokens: true },
    });

    if (!user?.notificationTokens) return;

    for (const token of user.notificationTokens) {
      // Exemplo com Firebase Admin SDK
      // await admin.messaging().send({
      //   token,
      //   notification: {
      //     title: alert.title,
      //     body: alert.message,
      //   },
      //   data: {
      //     alertId: alert.id.toString(),
      //     type: alert.type,
      //   },
      // });

      console.log(`📱 Notificação enviada para token: ${token}`);
    }
  } catch (error) {
    console.error('❌ Erro ao enviar notificação:', error);
  }
}

/**
 * Agenda a tarefa para rodar diariamente às 8h
 * Formato cron: "0 8 * * *" = 8h da manhã todo dia
 */
export function scheduleAlerts() {
  // Produção: 8h da manhã
  const cronSchedule = process.env.NODE_ENV === 'production' 
    ? '0 8 * * *'  // 8h todo dia
    : '*/5 * * * *'; // A cada 5 minutos para testes

  cron.schedule(cronSchedule, generateDailyAlerts, {
    timezone: 'America/Sao_Paulo', // Fuso horário Brasil
  });

  console.log(`⏰ Agendador de alertas iniciado (${cronSchedule})`);
}

/**
 * Função para testes - gera alertas manualmente
 */
export async function triggerAlertsNow() {
  console.log('🔥 Acionando alertas manualmente...');
  await generateDailyAlerts();
}