import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { createAiProviderFromEnv } from '@edmo/ai-provider';
import type { AiProvider } from '@edmo/ai-provider';
import { PrismaService } from '../prisma/prisma.service.js';

const MANAGER_ROLES = ['INSTITUTION_ADMIN', 'MARKETING_MANAGER'] as const;
const PROSPECT_STAGES = ['NEW', 'INQUIRY', 'ENGAGED', 'APPLICANT', 'ADMITTED', 'DEPOSITED', 'ENROLLED', 'CLOSED'] as const;
const LEAD_SOURCES = [
  'WEBSITE', 'ORGANIC_SEARCH', 'PAID_SEARCH', 'SOCIAL_MEDIA', 'REFERRAL',
  'EVENT', 'HIGH_SCHOOL_COUNSELOR', 'EDUCATION_AGENT', 'COMMON_APP', 'IMPORT', 'OTHER',
] as const;
const CAMPAIGN_TYPES = [
  'PROGRAM_AWARENESS', 'LEAD_NURTURE', 'EVENT_PROMOTION',
  'APPLICATION_CONVERSION', 'YIELD', 'OTHER',
] as const;

type ProspectStageValue = (typeof PROSPECT_STAGES)[number];
type LeadSourceValue = (typeof LEAD_SOURCES)[number];
type CampaignTypeValue = (typeof CAMPAIGN_TYPES)[number];
type CampaignConsentStatus = 'GRANTED' | 'DENIED' | 'REVOKED';

interface CreateProspectInput {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  city?: string;
  stateProvince?: string;
  countryCode?: string;
  source?: LeadSourceValue;
  stage?: ProspectStageValue;
  interestedProgramCodes?: string[];
}

interface SegmentInput {
  name: string;
  description?: string;
  programCodes?: string[];
  stages?: ProspectStageValue[];
  sources?: LeadSourceValue[];
  countryCodes?: string[];
}

interface CampaignInput {
  name: string;
  objective: string;
  campaignType: CampaignTypeValue;
  audienceSegmentId: string;
  primaryChannel?: 'EMAIL';
}

interface ConsentInput {
  prospectId: string;
  status: CampaignConsentStatus;
  eventKey: string;
  source: string;
  noticeVersion?: string;
  evidenceRef?: string;
}

interface CampaignContent {
  subject: string;
  bodyText: string;
}

function requireText(value: string, field: string, maxLength: number): string {
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength) {
    throw new BadRequestException(field + ' is required and must be at most ' + maxLength + ' characters.');
  }
  return normalized;
}

function objectValue(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function validateArray<T extends string>(
  value: string[] | undefined,
  allowed: readonly T[],
  field: string,
  limit = 20,
): T[] {
  const items = value ?? [];
  if (!Array.isArray(items) || items.length > limit) {
    throw new BadRequestException(field + ' must contain at most ' + limit + ' values.');
  }
  for (const item of items) {
    if (!allowed.includes(item as T)) throw new BadRequestException('Unsupported ' + field + ' value: ' + item);
  }
  return [...new Set(items)] as T[];
}

@Injectable()
export class MarketingService {
  private readonly aiProvider: AiProvider;

  constructor(private readonly prisma: PrismaService) {
    this.aiProvider = createAiProviderFromEnv();
  }

  private async getMembership(institutionId: string, membershipId: string) {
    if (process.env.NODE_ENV === 'production') {
      throw new UnauthorizedException('Marketing prototype routes require authenticated principal integration; development headers are disabled in production.');
    }
    if (!institutionId || !membershipId) {
      throw new UnauthorizedException('x-institution-id and x-membership-id are required in local development.');
    }
    const membership = await this.prisma.institutionMembership.findFirst({
      where: { institutionId, id: membershipId, status: 'ACTIVE' },
      include: { user: { select: { id: true, displayName: true, email: true } } },
    });
    if (!membership) throw new ForbiddenException('Active membership not found in this institution.');
    return membership;
  }

  private async requireManager(institutionId: string, membershipId: string) {
    const membership = await this.getMembership(institutionId, membershipId);
    if (!(MANAGER_ROLES as readonly string[]).includes(membership.role)) {
      throw new ForbiddenException('This action requires an institution administrator or marketing manager.');
    }
    return membership;
  }

  async getDemoContext() {
    if (process.env.NODE_ENV === 'production') {
      throw new NotFoundException('Demo context is available only in local development.');
    }
    const institution = await this.prisma.institution.findUnique({
      where: { slug: 'northstar-university' },
      select: { id: true, name: true, slug: true },
    });
    if (!institution) throw new NotFoundException('Seed Northstar University before opening the marketing workspace.');
    const memberships = await this.prisma.institutionMembership.findMany({
      where: {
        institutionId: institution.id,
        status: 'ACTIVE',
        role: { in: [...MANAGER_ROLES] },
      },
      orderBy: { role: 'asc' },
      select: {
        id: true,
        role: true,
        user: { select: { displayName: true, email: true } },
      },
    });
    return { institution, memberships };
  }

  async dashboard(institutionId: string, membershipId: string) {
    await this.getMembership(institutionId, membershipId);
    const [
      prospects,
      newProspects,
      campaigns,
      pendingApprovals,
      events,
      suppressed,
    ] = await Promise.all([
      this.prisma.prospect.count({ where: { institutionId } }),
      this.prisma.prospect.count({ where: { institutionId, stage: 'NEW' } }),
      this.prisma.campaign.count({ where: { institutionId } }),
      this.prisma.campaignApproval.count({ where: { institutionId, status: 'PENDING' } }),
      this.prisma.campaignEvent.findMany({
        where: { institutionId, eventType: { in: ['SENT', 'DELIVERED', 'OPENED', 'CLICKED', 'BOUNCED', 'UNSUBSCRIBED', 'CONVERTED', 'FAILED'] } },
        select: { eventType: true },
      }),
      this.prisma.campaignAudienceMember.count({ where: { institutionId, status: 'SUPPRESSED' } }),
    ]);
    const eventCounts: Record<string, number> = {};
    for (const event of events) eventCounts[event.eventType] = (eventCounts[event.eventType] ?? 0) + 1;
    return { prospects, newProspects, campaigns, pendingApprovals, suppressedRecipients: suppressed, eventCounts };
  }

  async listProspects(
    institutionId: string,
    membershipId: string,
    filters: { query?: string; stage?: string; source?: string; take?: number },
  ) {
    await this.getMembership(institutionId, membershipId);
    const where: Record<string, unknown> = { institutionId };
    if (filters.stage) {
      if (!(PROSPECT_STAGES as readonly string[]).includes(filters.stage)) throw new BadRequestException('Unsupported prospect stage.');
      where.stage = filters.stage;
    }
    if (filters.source) {
      if (!(LEAD_SOURCES as readonly string[]).includes(filters.source)) throw new BadRequestException('Unsupported lead source.');
      where.source = filters.source;
    }
    const query = filters.query?.trim();
    if (query) {
      where.OR = [
        { firstName: { contains: query, mode: 'insensitive' } },
        { lastName: { contains: query, mode: 'insensitive' } },
        { email: { contains: query, mode: 'insensitive' } },
      ];
    }
    return this.prisma.prospect.findMany({
      where: where as never,
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(filters.take ?? 50, 1), 100),
      include: {
        consents: { orderBy: { capturedAt: 'desc' }, take: 6 },
        owner: { include: { user: { select: { displayName: true } } } },
        _count: { select: { interactions: true, applications: true } },
      },
    });
  }

  async createProspect(institutionId: string, membershipId: string, input: CreateProspectInput) {
    const owner = await this.requireManager(institutionId, membershipId);
    const email = requireText(input.email, 'Email', 320).toLowerCase();
    const emailNormalized = email;
    const firstName = requireText(input.firstName, 'First name', 100);
    const lastName = requireText(input.lastName, 'Last name', 100);
    const source = input.source ?? 'OTHER';
    const stage = input.stage ?? 'NEW';
    if (!(LEAD_SOURCES as readonly string[]).includes(source)) throw new BadRequestException('Unsupported lead source.');
    if (!(PROSPECT_STAGES as readonly string[]).includes(stage)) throw new BadRequestException('Unsupported prospect stage.');
    const interestedProgramCodes = [...new Set((input.interestedProgramCodes ?? []).map((x) => x.trim().toUpperCase()).filter(Boolean))];
    if (interestedProgramCodes.length > 20) throw new BadRequestException('At most 20 programme interests are allowed.');
    if (interestedProgramCodes.length) {
      const programs = await this.prisma.academicProgram.findMany({
        where: { institutionId, code: { in: interestedProgramCodes }, status: 'ACTIVE' },
        select: { code: true },
      });
      if (programs.length !== interestedProgramCodes.length) {
        throw new BadRequestException('One or more programme interests are not active programmes in this institution.');
      }
    }

    try {
      return await this.prisma.prospect.create({
        data: {
          institutionId,
          firstName,
          lastName,
          email,
          emailNormalized,
          phone: input.phone?.trim() || null,
          city: input.city?.trim() || null,
          stateProvince: input.stateProvince?.trim() || null,
          countryCode: input.countryCode?.trim().toUpperCase() || null,
          source,
          stage,
          interestedProgramCodes,
          ownerMembershipId: owner.id,
        },
      });
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
        throw new ConflictException('A prospect with this email already exists in this institution.');
      }
      throw error;
    }
  }

  async captureConsent(institutionId: string, membershipId: string, input: ConsentInput) {
    await this.requireManager(institutionId, membershipId);
    const eventKey = requireText(input.eventKey, 'Consent event key', 160);
    const source = requireText(input.source, 'Consent source', 80);
    const prospect = await this.prisma.prospect.findFirst({
      where: { id: input.prospectId, institutionId },
      select: { id: true },
    });
    if (!prospect) throw new NotFoundException('Prospect not found in this institution.');
    const prior = await this.prisma.consentRecord.findFirst({
      where: { institutionId, eventKey },
    });
    if (prior) {
      if (prior.prospectId !== prospect.id || prior.status !== input.status || prior.channel !== 'EMAIL' || prior.purpose !== 'MARKETING') {
        throw new ConflictException('Consent event key already identifies a different immutable consent event.');
      }
      return prior;
    }
    return this.prisma.consentRecord.create({
      data: {
        institutionId,
        prospectId: prospect.id,
        channel: 'EMAIL',
        purpose: 'MARKETING',
        status: input.status,
        source,
        noticeVersion: input.noticeVersion?.trim() || null,
        eventKey,
        evidenceRef: input.evidenceRef?.trim() || null,
      },
    });
  }

  private normalizeSegment(input: Pick<SegmentInput, 'programCodes' | 'stages' | 'sources' | 'countryCodes'>) {
    const programCodes = [...new Set((input.programCodes ?? []).map((x) => x.trim().toUpperCase()).filter(Boolean))];
    if (programCodes.length > 20 || programCodes.some((x) => x.length > 40)) {
      throw new BadRequestException('Programme-code filter is invalid.');
    }
    const stages = validateArray(input.stages, PROSPECT_STAGES, 'stages');
    const sources = validateArray(input.sources, LEAD_SOURCES, 'sources');
    const countryCodes = [...new Set((input.countryCodes ?? []).map((x) => x.trim().toUpperCase()).filter(Boolean))];
    if (countryCodes.length > 20 || countryCodes.some((x) => !/^[A-Z]{2}$/.test(x))) {
      throw new BadRequestException('Country codes must be two-letter ISO codes.');
    }
    return { programCodes, stages, sources, countryCodes };
  }

  async listSegments(institutionId: string, membershipId: string) {
    await this.getMembership(institutionId, membershipId);
    const segments = await this.prisma.audienceSegment.findMany({
      where: { institutionId },
      orderBy: { createdAt: 'desc' },
      include: { creator: { include: { user: { select: { displayName: true } } } }, _count: { select: { campaigns: true } } },
    });
    const counts = await Promise.all(segments.map((segment) => this.countSegmentMembers(institutionId, objectValue(segment.definition))));
    return segments.map((segment, index) => ({ ...segment, previewCount: counts[index] }));
  }

  async createSegment(institutionId: string, membershipId: string, input: SegmentInput) {
    const creator = await this.requireManager(institutionId, membershipId);
    const name = requireText(input.name, 'Segment name', 160);
    const definition = this.normalizeSegment(input);
    if (definition.programCodes.length) {
      const count = await this.prisma.academicProgram.count({
        where: { institutionId, status: 'ACTIVE', code: { in: definition.programCodes } },
      });
      if (count !== definition.programCodes.length) throw new BadRequestException('Segment references an inactive or unknown programme.');
    }
    const code = 'SEG_' + randomUUID().replace(/-/g, '').slice(0, 24).toUpperCase();
    return this.prisma.audienceSegment.create({
      data: {
        institutionId,
        code,
        name,
        description: input.description?.trim() || null,
        definition: definition as never,
        createdByMembershipId: creator.id,
      },
    });
  }

  private segmentWhere(institutionId: string, definitionInput: Record<string, unknown>) {
    const definition = this.normalizeSegment({
      programCodes: Array.isArray(definitionInput.programCodes) ? definitionInput.programCodes.filter((x): x is string => typeof x === 'string') : [],
      stages: Array.isArray(definitionInput.stages)
        ? definitionInput.stages.filter(
            (x): x is ProspectStageValue =>
              typeof x === 'string' && (PROSPECT_STAGES as readonly string[]).includes(x),
          )
        : [],
      sources: Array.isArray(definitionInput.sources)
        ? definitionInput.sources.filter(
            (x): x is LeadSourceValue =>
              typeof x === 'string' && (LEAD_SOURCES as readonly string[]).includes(x),
          )
        : [],
      countryCodes: Array.isArray(definitionInput.countryCodes) ? definitionInput.countryCodes.filter((x): x is string => typeof x === 'string') : [],
    });
    const where: Record<string, unknown> = { institutionId };
    if (definition.programCodes.length) where.interestedProgramCodes = { hasSome: definition.programCodes };
    if (definition.stages.length) where.stage = { in: definition.stages };
    if (definition.sources.length) where.source = { in: definition.sources };
    if (definition.countryCodes.length) where.countryCode = { in: definition.countryCodes };
    return where;
  }

  private async countSegmentMembers(institutionId: string, definition: Record<string, unknown>) {
    return this.prisma.prospect.count({ where: this.segmentWhere(institutionId, definition) as never });
  }

  async previewSegment(institutionId: string, membershipId: string, segmentId: string) {
    await this.getMembership(institutionId, membershipId);
    const segment = await this.prisma.audienceSegment.findFirst({ where: { id: segmentId, institutionId } });
    if (!segment) throw new NotFoundException('Audience segment not found.');
    const prospects = await this.prisma.prospect.findMany({
      where: this.segmentWhere(institutionId, objectValue(segment.definition)) as never,
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: {
        id: true, firstName: true, lastName: true, email: true, stage: true,
        source: true, interestedProgramCodes: true, consents: {
          where: { channel: 'EMAIL', purpose: 'MARKETING' },
          orderBy: { capturedAt: 'desc' },
          take: 1,
          select: { status: true, capturedAt: true },
        },
      },
    });
    const eligible = prospects.filter((prospect) => prospect.consents[0]?.status === 'GRANTED');
    return {
      segment,
      totalMatches: await this.countSegmentMembers(institutionId, objectValue(segment.definition)),
      returned: prospects.length,
      truncated: prospects.length === 200 && await this.countSegmentMembers(institutionId, objectValue(segment.definition)) > 200,
      consented: eligible.length,
      suppressed: prospects.length - eligible.length,
      prospects: prospects.map((prospect) => ({
        ...prospect,
        marketingConsent: prospect.consents[0]?.status ?? 'MISSING',
      })),
    };
  }

  async listCampaigns(institutionId: string, membershipId: string) {
    await this.getMembership(institutionId, membershipId);
    return this.prisma.campaign.findMany({
      where: { institutionId },
      orderBy: { updatedAt: 'desc' },
      take: 100,
      include: {
        segment: { select: { id: true, name: true } },
        messages: true,
        approvals: { orderBy: { requestedAt: 'desc' }, take: 1 },
        _count: { select: { audienceMembers: true, events: true } },
      },
    });
  }

  async createCampaign(institutionId: string, membershipId: string, input: CampaignInput) {
    const creator = await this.requireManager(institutionId, membershipId);
    const name = requireText(input.name, 'Campaign name', 180);
    const objective = requireText(input.objective, 'Campaign objective', 2000);
    if (!(CAMPAIGN_TYPES as readonly string[]).includes(input.campaignType)) throw new BadRequestException('Unsupported campaign type.');
    if (input.primaryChannel && input.primaryChannel !== 'EMAIL') {
      throw new BadRequestException('The Milestone 4 simulator currently supports EMAIL campaigns only.');
    }
    const segment = await this.prisma.audienceSegment.findFirst({
      where: { id: input.audienceSegmentId, institutionId },
      select: { id: true },
    });
    if (!segment) throw new BadRequestException('Audience segment must belong to this institution.');
    const code = 'MKT_' + randomUUID().replace(/-/g, '').slice(0, 24).toUpperCase();
    return this.prisma.campaign.create({
      data: {
        institutionId,
        code,
        name,
        objective,
        campaignType: input.campaignType,
        primaryChannel: 'EMAIL',
        status: 'DRAFT',
        audienceSegmentId: segment.id,
        createdByMembershipId: creator.id,
      },
      include: { segment: true, messages: true },
    });
  }

  async generateCampaignContent(institutionId: string, membershipId: string, campaignId: string) {
    const creator = await this.requireManager(institutionId, membershipId);
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, institutionId },
      include: { segment: { select: { name: true, description: true } } },
    });
    if (!campaign) throw new NotFoundException('Campaign not found.');
    if (!['DRAFT', 'PLANNED'].includes(campaign.status)) throw new ConflictException('Content can only be generated for a draft or planned campaign.');

    const schema = {
      type: 'object',
      additionalProperties: false,
      required: ['subject', 'bodyText'],
      properties: {
        subject: { type: 'string', minLength: 5, maxLength: 180 },
        bodyText: { type: 'string', minLength: 80, maxLength: 5000 },
      },
    };
    const generated = await this.aiProvider.generateStructured<CampaignContent, typeof schema>({
      systemInstruction:
        'You write accurate, respectful university marketing email drafts. Never invent accreditation, rankings, scholarships, outcomes, faculty claims, deadlines or guarantees. Do not add an invented URL, physical address or phone number. Keep claims limited to the provided objective and programme name. Include an honest preference/opt-out sentence. This is draft content only and is never sent by this operation.',
      prompt:
        'Institution: Northstar University (fictional demo).\nCampaign: ' + campaign.name +
        '\nObjective: ' + campaign.objective +
        '\nAudience segment: ' + campaign.segment.name +
        '\nWrite a concise email subject and plain-text body. Do not claim the recipient has not consented; a delivery tool will separately check permission.',
      schemaName: 'edmo_campaign_content_v1',
      schema,
      temperature: 0.4,
      maxOutputTokens: 1200,
      metadata: { campaignName: campaign.name, objective: campaign.objective },
    });
    const subject = requireText(generated.output.subject, 'Generated subject', 180);
    const bodyText = requireText(generated.output.bodyText, 'Generated body', 5000);
    if (bodyText.length < 80) throw new BadRequestException('Generated campaign body is too short.');
    return this.prisma.campaignMessage.upsert({
      where: {
        institutionId_campaignId_variantCode: {
          institutionId, campaignId, variantCode: 'PRIMARY',
        },
      },
      create: {
        institutionId, campaignId, variantCode: 'PRIMARY',
        channel: 'EMAIL', status: 'DRAFT', subject, bodyText,
      },
      update: { status: 'DRAFT', subject, bodyText },
    });
  }

  private async resolveSegmentRecipients(institutionId: string, campaignId: string, segmentId: string) {
    const segment = await this.prisma.audienceSegment.findFirst({
      where: { id: segmentId, institutionId },
    });
    if (!segment) throw new NotFoundException('Campaign segment not found.');
    const segmentWhere = this.segmentWhere(institutionId, objectValue(segment.definition)) as never;
    const totalMatches = await this.prisma.prospect.count({ where: segmentWhere });
    const prospects = await this.prisma.prospect.findMany({
      where: segmentWhere,
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: 500,
    });
    if (totalMatches > 500) {
      return {
        total: totalMatches,
        returned: prospects.length,
        eligible: 0,
        suppressed: 0,
        truncated: true,
      };
    }
    if (!prospects.length) {
      return { total: totalMatches, returned: 0, eligible: 0, suppressed: 0, truncated: false };
    }

    const ids = prospects.map((x) => x.id);
    const consentEvents = await this.prisma.consentRecord.findMany({
      where: {
        institutionId, prospectId: { in: ids },
        channel: 'EMAIL', purpose: 'MARKETING',
      },
      orderBy: [{ capturedAt: 'desc' }, { createdAt: 'desc' }],
    });
    const latestConsent = new Map<string, (typeof consentEvents)[number]>();
    for (const event of consentEvents) {
      if (!latestConsent.has(event.prospectId)) latestConsent.set(event.prospectId, event);
    }

    let eligible = 0;
    const now = new Date();
    for (const prospect of prospects) {
      const consent = latestConsent.get(prospect.id);
      const allowed = consent?.status === 'GRANTED';
      if (allowed) eligible += 1;
      const previous = await this.prisma.campaignAudienceMember.findFirst({
        where: { institutionId, campaignId, prospectId: prospect.id },
        select: { status: true, contactedAt: true },
      });
      const nextStatus = allowed
        ? previous?.status === 'CONTACTED' ? 'CONTACTED' : 'SELECTED'
        : 'SUPPRESSED';
      const suppressionReason = allowed
        ? null
        : consent?.status === 'REVOKED'
          ? 'MARKETING_CONSENT_REVOKED'
          : consent?.status === 'DENIED'
            ? 'MARKETING_CONSENT_DENIED'
            : 'MARKETING_CONSENT_MISSING';

      await this.prisma.campaignAudienceMember.upsert({
        where: {
          institutionId_campaignId_prospectId: { institutionId, campaignId, prospectId: prospect.id },
        },
        create: {
          institutionId,
          campaignId,
          prospectId: prospect.id,
          status: nextStatus,
          suppressionReason,
          consentCheckedAt: now,
          contactedAt: null,
        },
        update: {
          status: nextStatus,
          suppressionReason,
          consentCheckedAt: now,
        },
      });
    }
    return {
      total: totalMatches,
      returned: prospects.length,
      eligible,
      suppressed: prospects.length - eligible,
      truncated: totalMatches > prospects.length,
    };
  }

  async previewCampaignAudience(institutionId: string, membershipId: string, campaignId: string) {
    await this.getMembership(institutionId, membershipId);
    const campaign = await this.prisma.campaign.findFirst({ where: { id: campaignId, institutionId } });
    if (!campaign) throw new NotFoundException('Campaign not found.');
    const counts = await this.resolveSegmentRecipients(institutionId, campaign.id, campaign.audienceSegmentId);
    const members = await this.prisma.campaignAudienceMember.findMany({
      where: { institutionId, campaignId },
      include: { prospect: { select: { firstName: true, lastName: true, email: true } } },
      orderBy: { selectedAt: 'asc' },
    });
    return { ...counts, members };
  }

  async requestCampaignApproval(institutionId: string, membershipId: string, campaignId: string) {
    const requester = await this.requireManager(institutionId, membershipId);
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, institutionId },
      include: { messages: true, approvals: { orderBy: { requestedAt: 'desc' }, take: 1 } },
    });
    if (!campaign) throw new NotFoundException('Campaign not found.');
    if (campaign.status !== 'DRAFT' && campaign.status !== 'PLANNED') {
      throw new ConflictException('Only draft or planned campaigns can be submitted for approval.');
    }
    if (!campaign.messages.some((message) => message.channel === 'EMAIL' && message.status === 'DRAFT' && message.subject && message.bodyText)) {
      throw new BadRequestException('Generate and save a complete email draft before requesting approval.');
    }
    const audience = await this.resolveSegmentRecipients(institutionId, campaign.id, campaign.audienceSegmentId);
    if (audience.truncated) {
      throw new BadRequestException('This audience exceeds the 500-recipient prototype limit. Narrow the segment before requesting approval.');
    }
    if (audience.eligible === 0) throw new BadRequestException('No recipients currently have granted email marketing consent.');
    const pending = await this.prisma.campaignApproval.findFirst({
      where: { institutionId, campaignId, status: 'PENDING' },
    });
    if (pending) throw new ConflictException('This campaign already has a pending approval request.');

    const approval = await this.prisma.$transaction(async (tx) => {
      await tx.campaign.update({ where: { id: campaign.id }, data: { status: 'PENDING_APPROVAL' } });
      return tx.campaignApproval.create({
        data: {
          institutionId,
          campaignId,
          requestedByMembershipId: requester.id,
          status: 'PENDING',
          payload: {
            campaignName: campaign.name,
            subject: campaign.messages.find((message) => message.status === 'DRAFT')?.subject,
            audience,
            channel: 'EMAIL',
            deliveryMode: 'SIMULATED',
          } as never,
        },
      });
    });
    return { approval, audience };
  }

  async listApprovals(institutionId: string, membershipId: string) {
    await this.getMembership(institutionId, membershipId);
    return this.prisma.campaignApproval.findMany({
      where: { institutionId, status: 'PENDING' },
      orderBy: { requestedAt: 'asc' },
      include: {
        campaign: { include: { segment: true, messages: true } },
        requestedBy: { include: { user: { select: { displayName: true, email: true } } } },
      },
    });
  }

  async reviewCampaignApproval(
    institutionId: string,
    membershipId: string,
    approvalId: string,
    decision: 'APPROVE' | 'REJECT',
    reason?: string,
  ) {
    const reviewer = await this.requireManager(institutionId, membershipId);
    const approval = await this.prisma.campaignApproval.findFirst({
      where: { id: approvalId, institutionId },
      include: { campaign: { include: { messages: true } }, requestedBy: { select: { userId: true } } },
    });
    if (!approval) throw new NotFoundException('Campaign approval not found.');
    if (approval.status !== 'PENDING') throw new ConflictException('Campaign approval was already reviewed.');
    if (approval.requestedBy.userId === reviewer.userId) {
      throw new ForbiddenException('The requester cannot approve their own campaign.');
    }
    if (decision === 'APPROVE' && !approval.campaign.messages.some((message) => message.status === 'DRAFT' && message.subject && message.bodyText)) {
      throw new ConflictException('Campaign content changed or is missing. Recreate the approval request after fixing it.');
    }
    const status = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.campaignApproval.updateMany({
        where: { id: approval.id, institutionId, status: 'PENDING' },
        data: {
          status,
          reviewedByMembershipId: reviewer.id,
          decisionReason: reason?.trim() || null,
          reviewedAt: new Date(),
        },
      });
      if (updated.count !== 1) throw new ConflictException('Campaign approval was already reviewed.');

      await tx.campaign.update({
        where: { id: approval.campaignId },
        data: {
          status: decision === 'APPROVE' ? 'APPROVED' : 'DRAFT',
          approvedAt: decision === 'APPROVE' ? new Date() : null,
        },
      });
      if (decision === 'APPROVE') {
        await tx.campaignMessage.updateMany({
          where: { institutionId, campaignId: approval.campaignId, status: 'DRAFT' },
          data: { status: 'APPROVED' },
        });
      }
    });
    return { approvalId: approval.id, campaignId: approval.campaignId, status };
  }

  async simulateCampaignDelivery(institutionId: string, membershipId: string, campaignId: string) {
    await this.requireManager(institutionId, membershipId);
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, institutionId },
      include: {
        messages: { where: { status: 'APPROVED', channel: 'EMAIL' } },
        approvals: { where: { status: 'APPROVED' }, orderBy: { reviewedAt: 'desc' }, take: 1 },
      },
    });
    if (!campaign) throw new NotFoundException('Campaign not found.');
    if (campaign.status !== 'APPROVED' && campaign.status !== 'ACTIVE' && campaign.status !== 'COMPLETED') {
      throw new ConflictException('Campaign must have an approved human decision before simulated delivery.');
    }
    if (!campaign.approvals.length || !campaign.messages.length) {
      throw new ConflictException('An approved campaign and approved email content are required.');
    }

    const before = await this.prisma.campaignEvent.count({
      where: { institutionId, campaignId, eventType: 'DELIVERED' },
    });
    const members = await this.prisma.campaignAudienceMember.findMany({
      where: { institutionId, campaignId, status: 'SELECTED' },
      select: { id: true, prospectId: true, contactedAt: true },
    });

    let processedWithConsent = 0;
    let suppressedDuringFinalCheck = 0;
    let idempotentRecipientsSkipped = 0;
    for (const member of members) {
      const wasCreated = await this.prisma.$transaction(async (tx) => {
        // Re-read consent inside the same serializable transaction as the simulated event.
        const latestConsent = await tx.consentRecord.findFirst({
          where: { institutionId, prospectId: member.prospectId, channel: 'EMAIL', purpose: 'MARKETING' },
          orderBy: [{ capturedAt: 'desc' }, { createdAt: 'desc' }],
        });
        if (latestConsent?.status !== 'GRANTED') {
          await tx.campaignAudienceMember.update({
            where: { id: member.id },
            data: {
              status: 'SUPPRESSED',
              suppressionReason: latestConsent?.status === 'REVOKED'
                ? 'MARKETING_CONSENT_REVOKED_AT_DELIVERY'
                : latestConsent?.status === 'DENIED'
                  ? 'MARKETING_CONSENT_DENIED_AT_DELIVERY'
                  : 'MARKETING_CONSENT_MISSING_AT_DELIVERY',
              consentCheckedAt: new Date(),
            },
          });
          return 'SUPPRESSED' as const;
        }

        const sentKey = 'simulated:' + campaignId + ':' + member.prospectId + ':sent:v1';
        const deliveredKey = 'simulated:' + campaignId + ':' + member.prospectId + ':delivered:v1';
        const existingDelivery = await tx.campaignEvent.findUnique({
          where: { institutionId_eventKey: { institutionId, eventKey: deliveredKey } },
          select: { id: true },
        });
        await tx.campaignEvent.upsert({
          where: { institutionId_eventKey: { institutionId, eventKey: sentKey } },
          create: {
            institutionId, campaignId, prospectId: member.prospectId,
            eventKey: sentKey, eventType: 'SENT', channel: 'EMAIL',
            metadata: { mode: 'SIMULATED', messageIds: campaign.messages.map((message) => message.id) },
          },
          update: {},
        });
        await tx.campaignEvent.upsert({
          where: { institutionId_eventKey: { institutionId, eventKey: deliveredKey } },
          create: {
            institutionId, campaignId, prospectId: member.prospectId,
            eventKey: deliveredKey, eventType: 'DELIVERED', channel: 'EMAIL',
            metadata: { mode: 'SIMULATED' },
          },
          update: {},
        });
        await tx.campaignAudienceMember.update({
          where: { id: member.id },
          data: {
            status: 'CONTACTED',
            contactedAt: member.contactedAt ?? new Date(),
            consentCheckedAt: new Date(),
            suppressionReason: null,
          },
        });
        return existingDelivery ? 'DUPLICATE' as const : 'CREATED' as const;
      }, { isolationLevel: 'Serializable' });

      if (wasCreated === 'CREATED') processedWithConsent += 1;
      else if (wasCreated === 'SUPPRESSED') suppressedDuringFinalCheck += 1;
      else idempotentRecipientsSkipped += 1;
    }

    const after = await this.prisma.campaignEvent.count({
      where: { institutionId, campaignId, eventType: 'DELIVERED' },
    });
    await this.prisma.campaign.update({
      where: { id: campaign.id },
      data: { status: 'COMPLETED' },
    });
    const suppressed = await this.prisma.campaignAudienceMember.count({
      where: { institutionId, campaignId, status: 'SUPPRESSED' },
    });
    return {
      campaignId,
      mode: 'SIMULATED',
      recipientsConsidered: members.length,
      deliveryEventsCreated: Math.max(0, after - before),
      newRecipientsProcessed: processedWithConsent,
      idempotentRecipientsSkipped,
      suppressedDuringFinalConsentCheck: suppressedDuringFinalCheck,
      suppressedTotal: suppressed,
      externalMessagesSent: 0,
      note: 'No external email provider was called. SENT and DELIVERED are simulated audit events only.',
    };
  }

  async campaignMetrics(institutionId: string, membershipId: string, campaignId: string) {
    await this.getMembership(institutionId, membershipId);
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, institutionId },
      include: {
        segment: { select: { name: true } },
        approvals: { orderBy: { requestedAt: 'desc' }, take: 1 },
      },
    });
    if (!campaign) throw new NotFoundException('Campaign not found.');
    const [members, events] = await Promise.all([
      this.prisma.campaignAudienceMember.findMany({
        where: { institutionId, campaignId },
        select: { status: true, suppressionReason: true },
      }),
      this.prisma.campaignEvent.findMany({
        where: { institutionId, campaignId },
        select: { eventType: true, prospectId: true, occurredAt: true },
        orderBy: { occurredAt: 'asc' },
      }),
    ]);
    const counts: Record<string, number> = {};
    for (const event of events) counts[event.eventType] = (counts[event.eventType] ?? 0) + 1;
    const uniqueRecipients = (eventType: string) =>
      new Set(events.filter((event) => event.eventType === eventType).map((event) => event.prospectId)).size;
    const delivered = uniqueRecipients('DELIVERED');
    const opens = uniqueRecipients('OPENED');
    const clicks = uniqueRecipients('CLICKED');
    const bounces = uniqueRecipients('BOUNCED');
    const unsubscribes = uniqueRecipients('UNSUBSCRIBED');
    return {
      campaign,
      audience: {
        total: members.length,
        selected: members.filter((x) => x.status === 'SELECTED').length,
        contacted: members.filter((x) => x.status === 'CONTACTED').length,
        suppressed: members.filter((x) => x.status === 'SUPPRESSED').length,
        failed: members.filter((x) => x.status === 'FAILED').length,
        suppressionReasons: members.reduce<Record<string, number>>((result, x) => {
          if (x.suppressionReason) result[x.suppressionReason] = (result[x.suppressionReason] ?? 0) + 1;
          return result;
        }, {}),
      },
      events: counts,
      rates: {
        openRate: delivered ? Number((opens / delivered * 100).toFixed(2)) : 0,
        clickRate: delivered ? Number((clicks / delivered * 100).toFixed(2)) : 0,
        bounceRate: delivered ? Number((bounces / delivered * 100).toFixed(2)) : 0,
        unsubscribeRate: delivered ? Number((unsubscribes / delivered * 100).toFixed(2)) : 0,
      },
      note: 'Metrics are derived only from stored campaign events. Synthetic deliveries do not imply real email transmission.',
    };
  }

  async recordSimulatedEngagement(
    institutionId: string,
    membershipId: string,
    campaignId: string,
    prospectId: string,
    eventType: 'OPENED' | 'CLICKED' | 'BOUNCED' | 'UNSUBSCRIBED' | 'CONVERTED',
    idempotencyKey: string,
  ) {
    await this.requireManager(institutionId, membershipId);
    const campaign = await this.prisma.campaign.findFirst({ where: { id: campaignId, institutionId } });
    if (!campaign) throw new NotFoundException('Campaign not found.');
    const member = await this.prisma.campaignAudienceMember.findFirst({
      where: { institutionId, campaignId, prospectId },
      select: { id: true, status: true },
    });
    if (!member) throw new NotFoundException('Prospect is not part of this campaign audience.');
    if (member.status !== 'CONTACTED' && eventType !== 'UNSUBSCRIBED') {
      throw new ConflictException('Engagement can only be recorded for simulated contacted recipients.');
    }
    const eventKey = requireText(idempotencyKey, 'Event idempotency key', 180);
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.campaignEvent.findFirst({ where: { institutionId, eventKey } });
      if (existing) {
        if (existing.campaignId !== campaignId || existing.prospectId !== prospectId || existing.eventType !== eventType) {
          throw new ConflictException('Event idempotency key already identifies a different engagement event.');
        }
        return existing;
      }

      if (eventType === 'UNSUBSCRIBED') {
        const consentEventKey = 'unsub:' + createHash('sha256').update(eventKey).digest('hex');
        const existingConsent = await tx.consentRecord.findFirst({
          where: { institutionId, eventKey: consentEventKey },
        });
        if (!existingConsent) {
          await tx.consentRecord.create({
            data: {
              institutionId,
              prospectId,
              channel: 'EMAIL',
              purpose: 'MARKETING',
              status: 'REVOKED',
              source: 'SIMULATED_CAMPAIGN_UNSUBSCRIBE',
              noticeVersion: 'marketing-simulator-v1',
              eventKey: consentEventKey,
              evidenceRef: 'campaign:' + campaignId,
            },
          });
        } else if (existingConsent.prospectId !== prospectId || existingConsent.status !== 'REVOKED') {
          throw new ConflictException('Unsubscribe idempotency key conflicts with existing consent history.');
        }
      }

      const event = await tx.campaignEvent.create({
        data: {
          institutionId,
          campaignId,
          prospectId,
          eventKey,
          eventType,
          channel: 'EMAIL',
          metadata: { mode: 'SIMULATED' },
        },
      });
      if (eventType === 'UNSUBSCRIBED') {
        await tx.campaignAudienceMember.updateMany({
          where: { institutionId, campaignId, prospectId },
          data: {
            status: 'SUPPRESSED',
            suppressionReason: 'MARKETING_CONSENT_REVOKED_BY_UNSUBSCRIBE',
            consentCheckedAt: new Date(),
          },
        });
      }
      return event;
    });
  }

}
