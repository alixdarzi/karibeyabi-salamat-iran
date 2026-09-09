import { operationalFailure, operationalSuccess, requireOperationalIdentity } from '../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { principal, user } = await requireOperationalIdentity(request);
    return operationalSuccess({
      user: {
        id: user.id,
        mobileE164: user.mobileE164,
        status: user.status,
        accountRoles: user.accountRoles,
      },
      staffRoles: principal.staffRoles,
      organizationMemberships: principal.organizationMemberships,
    });
  } catch (error) {
    return operationalFailure(error);
  }
}
