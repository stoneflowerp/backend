import { prisma } from '../../utils/prisma.js';

export class ActivityController {
  /**
   * GET /api/activities
   * Retorna todas as atividades do sistema
   */
  async getActivities(req, res) {
    try {
      const activities = await prisma.activity.findMany({
        include: {
          lead: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
            },
          },
          opportunity: {
            select: {
              id: true,
              title: true,
              stage: true,
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
      });

      return res.status(200).json({
        success: true,
        data: activities,
        count: activities.length,
      });
    } catch (error) {
      console.error('Error fetching activities:', error);
      return res.status(500).json({
        success: false,
        error: 'Failed to fetch activities',
      });
    }
  }

  /**
   * GET /api/activities/lead/:leadId
   * Retorna todas as atividades de um lead específico
   */
  async getLeadActivities(req, res) {
    try {
      const { leadId } = req.params;

      if (!leadId) {
        return res.status(400).json({
          success: false,
          error: 'Lead ID is required',
        });
      }

      const activities = await prisma.activity.findMany({
        where: {
          leadId: leadId,
        },
        include: {
          lead: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
            },
          },
          opportunity: {
            select: {
              id: true,
              title: true,
              stage: true,
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
      });

      return res.status(200).json({
        success: true,
        data: activities,
        count: activities.length,
      });
    } catch (error) {
      console.error('Error fetching lead activities:', error);
      return res.status(500).json({
        success: false,
        error: 'Failed to fetch lead activities',
      });
    }
  }

  /**
   * GET /api/activities/opportunity/:opportunityId
   * Retorna todas as atividades de uma oportunidade específica
   */
  async getOpportunityActivities(req, res) {
    try {
      const { opportunityId } = req.params;

      if (!opportunityId) {
        return res.status(400).json({
          success: false,
          error: 'Opportunity ID is required',
        });
      }

      const activities = await prisma.activity.findMany({
        where: {
          opportunityId: opportunityId,
        },
        include: {
          lead: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
            },
          },
          opportunity: {
            select: {
              id: true,
              title: true,
              stage: true,
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
      });

      return res.status(200).json({
        success: true,
        data: activities,
        count: activities.length,
      });
    } catch (error) {
      console.error('Error fetching opportunity activities:', error);
      return res.status(500).json({
        success: false,
        error: 'Failed to fetch opportunity activities',
      });
    }
  }

  /**
   * POST /api/activities
   * Cria uma nova atividade
   * Body: {
   *   type: string (e.g., 'call', 'email', 'meeting', 'note')
   *   title: string
   *   description?: string
   *   leadId?: string
   *   opportunityId?: string
   *   dueDate?: Date
   *   status?: string (e.g., 'pending', 'completed')
   * }
   */
  async createActivity(req, res) {
    try {
      const {
        type,
        title,
        description,
        leadId,
        opportunityId,
        dueDate,
        status = 'pending',
      } = req.body;

      // Validações básicas
      if (!type || !title) {
        return res.status(400).json({
          success: false,
          error: 'Type and title are required',
        });
      }

      if (!leadId && !opportunityId) {
        return res.status(400).json({
          success: false,
          error: 'Either leadId or opportunityId is required',
        });
      }

      // Verificar se lead existe (se informado)
      if (leadId) {
        const leadExists = await prisma.lead.findUnique({
          where: { id: leadId },
        });

        if (!leadExists) {
          return res.status(404).json({
            success: false,
            error: 'Lead not found',
          });
        }
      }

      // Verificar se opportunity existe (se informado)
      if (opportunityId) {
        const opportunityExists = await prisma.opportunity.findUnique({
          where: { id: opportunityId },
        });

        if (!opportunityExists) {
          return res.status(404).json({
            success: false,
            error: 'Opportunity not found',
          });
        }
      }

      // Criar atividade
      const activity = await prisma.activity.create({
        data: {
          type,
          title,
          description: description || null,
          leadId: leadId || null,
          opportunityId: opportunityId || null,
          dueDate: dueDate ? new Date(dueDate) : null,
          status,
        },
        include: {
          lead: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
            },
          },
          opportunity: {
            select: {
              id: true,
              title: true,
              stage: true,
            },
          },
        },
      });

      return res.status(201).json({
        success: true,
        data: activity,
        message: 'Activity created successfully',
      });
    } catch (error) {
      console.error('Error creating activity:', error);
      return res.status(500).json({
        success: false,
        error: 'Failed to create activity',
      });
    }
  }
}

export const activityController = new ActivityController();