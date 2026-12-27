export interface MenuVisibilityContext {
  userRole: string;
  isViewOnly: boolean;
  isOrgAdmin: boolean;
  isTeamAdmin: boolean;
  hasAppGrant?: boolean;
  enabledPagesInternalUsers?: string[] | null;
}
