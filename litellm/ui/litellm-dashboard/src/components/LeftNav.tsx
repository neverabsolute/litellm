import { SidebarBrand } from "@/components/shared/SidebarBrand";
import { canViewProjectsPage, projectReaderRoles } from "@/app/(dashboard)/hooks/projects/projectAccess";
import { useTeams } from "@/app/(dashboard)/hooks/teams/useTeams";
import useAuthorized from "@/app/(dashboard)/hooks/useAuthorized";
import useIsOrgAdmin from "@/app/(dashboard)/hooks/useIsOrgAdmin";
import { useLogout } from "@/app/(dashboard)/hooks/useLogout";
import { useTerminology } from "@/contexts/TerminologyContext";
import { useControlPlane } from "@/contexts/ControlPlaneContext";
import { controlPlaneRoute } from "@/lib/controlPlaneNavigation";
import { controlPlaneModeHref } from "@/lib/controlPlaneModeUrl";
import { controlPlaneMenuGroup, controlPlaneMenuGroups, SidebarLeaf } from "@/components/ControlPlaneSidebar";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  navMenuButtonClassName,
  navMenuClassName,
  navMenuSubButtonClassName,
  navMenuSubClassName,
  shellSidebarClassName,
} from "@/components/shared/sidebarStyles";
import {
  Activity,
  BarChart3,
  Bell,
  AppWindow,
  Building2,
  ChevronRight,
  Database,
  FileText,
  FlaskConical,
  Folder,
  Globe,
  House,
  KeyRound,
  Layers,
  Network,
  Palette,
  PiggyBank,
  PlayCircle,
  Route,
  Settings as SettingsIcon,
  ShieldCheck,
  Tags,
  Terminal,
  User,
  Users,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import ViewSwitcher from "@/components/Navbar/ViewSwitcher";
import { usePluginMode } from "@/contexts/PluginModeContext";
import { AriaSidebarLink } from "@/components/liteadmin/LiteAdmin";
import { usePathname } from "next/navigation";
import { type MouseEvent, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { productNames } from "@/i18n/untranslated/productNames";
import { groupText, labelText, prettify, sectionText } from "./leftNavLabels";
import { cn } from "@/lib/cva.config";
import { rolesWithCapability } from "../utils/capabilities";
import {
  all_admin_roles,
  internalUserRoles,
  isAdminRole,
  isProxyAdminRole,
  isUserTeamAdminForAnyTeam,
  rolesAllowedToViewWriteScopedPages,
  rolesWithWriteAccess,
  proxyAdminTierRoles,
} from "../utils/roles";
import { useGrantedApps } from "@/app/(dashboard)/apps/_components/useGrantedApps";
import type { MenuVisibilityContext } from "@/components/menuVisibilityContext";

export type { MenuVisibilityContext };
import SidebarAccountMenu from "./SidebarAccountMenu/SidebarAccountMenu";
import SidebarUsageCard from "./SidebarUsageCard";
import { routeSegmentForPathname, uiHref } from "@/utils/uiHref";

const ICON = { strokeWidth: 1.75 } as const;

interface SidebarProps {
  enabledPagesInternalUsers?: string[] | null;
}

export interface MenuItem {
  key: string;
  page: string;
  route?: string;
  label: React.ReactNode;
  untranslatedLabel?: string;
  roles?: string[];
  children?: MenuItem[];
  icon?: React.ReactNode;
}

export interface MenuGroup {
  groupLabel: string;
  items: MenuItem[];
  roles?: string[];
}

export const ORG_ADMIN_PAGES: ReadonlySet<string> = new Set(["organizations", "users"]);

const adminPageVisibility = (item: MenuItem, context: MenuVisibilityContext, isAdmin: boolean): boolean | null => {
  if (!ORG_ADMIN_PAGES.has(item.page)) return null;
  const hasRoleAccess = !item.roles || item.roles.includes(context.userRole) || context.isOrgAdmin;
  if (!hasRoleAccess) return false;
  if (!isAdmin && context.enabledPagesInternalUsers != null) {
    return context.enabledPagesInternalUsers.includes(item.page);
  }
  return true;
};

const projectPageIsVisible = (item: MenuItem, context: MenuVisibilityContext): boolean => {
  if (item.key !== "projects") return true;
  return canViewProjectsPage({
    userRole: context.userRole,
    isOrgAdmin: context.isOrgAdmin,
    isTeamAdmin: context.isTeamAdmin,
  });
};

const pageIsEnabledForInternalUser = (item: MenuItem, context: MenuVisibilityContext): boolean => {
  const enabledPages = context.enabledPagesInternalUsers;
  if (enabledPages == null) return true;
  if (item.children?.some((child) => enabledPages.includes(child.page))) return true;
  return enabledPages.includes(item.page);
};

const CUSTOMER_PORTAL_ADMIN_KEYS: ReadonlySet<string> = new Set([
  "customers",
  "apps",
  "app-groups",
  "customer-access",
  "customer-settings",
]);

const menuItemIsVisible = (item: MenuItem, context: MenuVisibilityContext, isAdmin: boolean): boolean => {
  if (item.children && item.children.length === 0) return false;
  if (item.key === "apps" && context.hasAppGrant) return true;
  if (context.isViewOnly && CUSTOMER_PORTAL_ADMIN_KEYS.has(item.key)) return false;
  if (item.key === "llm-playground" && context.isViewOnly) return false;
  const adminVisibility = adminPageVisibility(item, context, isAdmin);
  if (adminVisibility !== null) return adminVisibility;
  if (!projectPageIsVisible(item, context)) return false;
  if (item.roles && !item.roles.includes(context.userRole)) return false;
  if (!isAdmin && context.enabledPagesInternalUsers != null) return pageIsEnabledForInternalUser(item, context);
  return true;
};

export const visibleMenuGroups = (groups: readonly MenuGroup[], context: MenuVisibilityContext): MenuGroup[] => {
  const isAdmin = isAdminRole(context.userRole);
  const filterItems = (items: MenuItem[]): MenuItem[] =>
    items
      .map((item) => ({ ...item, children: item.children ? filterItems(item.children) : undefined }))
      .filter((item) => menuItemIsVisible(item, context, isAdmin));

  return groups
    .filter((group) => !group.roles || group.roles.includes(context.userRole))
    .map((group) => ({ groupLabel: group.groupLabel, items: filterItems(group.items) }))
    .filter((group) => group.items.length > 0);
};

// Menu groups organized by category - defined outside component for export.
// Shape (key/page/label/roles/children) is consumed by page_utils.ts; only the
// icons changed to lucide as part of the sidebar redesign.
const customerPortalGroups: MenuGroup[] = [
  {
    groupLabel: "CUSTOMER MANAGEMENT",
    items: [
      {
        key: "customers",
        page: "customers",
        label: "shell.nav.items.customers",
        icon: <Building2 {...ICON} />,
        roles: all_admin_roles.filter(isProxyAdminRole),
      },
      {
        key: "apps",
        page: "apps",
        label: "apps.title",
        icon: <AppWindow {...ICON} />,
        roles: all_admin_roles.filter(isProxyAdminRole),
      },
      {
        key: "app-groups",
        page: "app-groups",
        label: "apps.groups.title",
        icon: <Layers {...ICON} />,
        roles: all_admin_roles.filter(isProxyAdminRole),
      },
      {
        key: "customer-access",
        page: "customers/access",
        label: "apps.internalAccess.title",
        icon: <ShieldCheck {...ICON} />,
        roles: all_admin_roles.filter(isProxyAdminRole),
      },
      {
        key: "customer-settings",
        page: "customers/settings",
        label: "customerPortal.budgetGroups.title",
        icon: <SettingsIcon {...ICON} />,
        roles: all_admin_roles.filter(isProxyAdminRole),
      },
    ],
  },
];

const menuGroups: MenuGroup[] = [
  {
    groupLabel: "AI GATEWAY",
    items: [
      { key: "home", page: "home", label: "shell.nav.items.home", icon: <House {...ICON} /> },
      { key: "api-keys", page: "api-keys", label: "shell.nav.items.virtualKeys", icon: <KeyRound {...ICON} /> },
      {
        key: "llm-playground",
        page: "llm-playground",
        route: "playground",
        label: null,
        untranslatedLabel: productNames.playground,
        icon: <PlayCircle {...ICON} />,
        roles: rolesWithWriteAccess,
      },
      {
        key: "models",
        page: "models",
        route: "models-and-endpoints",
        label: "shell.nav.items.modelsAndEndpoints",
        icon: <Network {...ICON} />,
        roles: rolesAllowedToViewWriteScopedPages,
      },
    ],
  },
  {
    groupLabel: "OBSERVABILITY",
    items: [
      {
        key: "new_usage",
        page: "new_usage",
        route: "usage",
        icon: <BarChart3 {...ICON} />,
        roles: [...all_admin_roles, ...internalUserRoles],
        label: "shell.nav.items.usage",
      },
      {
        key: "alerts",
        page: "alerts",
        label: "shell.nav.items.alerts",
        icon: <Bell {...ICON} />,
        roles: rolesWithCapability("viewGlobalSpend"),
      },
      {
        key: "ip-analytics",
        page: "ip-analytics",
        icon: <Globe {...ICON} />,
        roles: proxyAdminTierRoles,
        label: "shell.nav.items.ipAnalytics",
      },
      {
        key: "cost-optimization",
        page: "cost-optimization",
        icon: <PiggyBank {...ICON} />,
        roles: [...all_admin_roles, ...internalUserRoles],
        label: "shell.nav.items.costOptimization",
      },
      { key: "logs", page: "logs", label: "shell.nav.items.logs", icon: <Activity {...ICON} /> },
    ],
  },
  {
    groupLabel: "ACCESS CONTROL",
    items: [
      { key: "teams", page: "teams", label: "shell.nav.items.teams", icon: <Users {...ICON} /> },
      {
        key: "projects",
        page: "projects",
        label: "shell.nav.items.projects",
        icon: <Folder {...ICON} />,
        roles: [...projectReaderRoles],
      },
      {
        key: "users",
        page: "users",
        label: "shell.nav.items.internalUsers",
        icon: <User {...ICON} />,
        roles: all_admin_roles,
      },
      {
        key: "organizations",
        page: "organizations",
        label: "shell.nav.items.organizations",
        icon: <Building2 {...ICON} />,
        roles: all_admin_roles,
      },
      {
        key: "budgets",
        page: "budgets",
        label: "shell.nav.items.budgets",
        icon: <Wallet {...ICON} />,
        roles: all_admin_roles,
      },
    ],
  },
  {
    groupLabel: "DEVELOPER TOOLS",
    items: [
      {
        key: "caching",
        page: "caching",
        label: "shell.nav.items.responseCache",
        icon: <Database {...ICON} />,
        roles: all_admin_roles,
      },
      {
        key: "experimental",
        page: "experimental",
        label: "shell.nav.items.experimental",
        icon: <FlaskConical {...ICON} />,
        children: [
          {
            key: "prompts",
            page: "prompts",
            label: "shell.nav.items.prompts",
            icon: <FileText {...ICON} />,
            roles: rolesWithCapability("viewPrompts"),
          },
          {
            key: "transform-request",
            page: "transform-request",
            label: null,
            untranslatedLabel: productNames.apiPlayground,
            icon: <Terminal {...ICON} />,
            roles: [...all_admin_roles, ...internalUserRoles],
          },
          {
            key: "tag-management",
            page: "tag-management",
            label: "shell.nav.items.tagManagement",
            icon: <Tags {...ICON} />,
            roles: all_admin_roles,
          },
        ],
      },
    ],
  },
  {
    groupLabel: "SETTINGS",
    roles: all_admin_roles,
    items: [
      {
        key: "settings",
        page: "settings",
        label: "shell.nav.items.settings",
        icon: <SettingsIcon {...ICON} />,
        roles: all_admin_roles,
        children: [
          {
            key: "router-settings",
            page: "router-settings",
            label: "shell.nav.items.routerSettings",
            icon: <Route {...ICON} />,
            roles: all_admin_roles,
          },
          {
            key: "logging-and-alerts",
            page: "logging-and-alerts",
            label: "shell.nav.items.loggingAndAlerts",
            icon: <Bell {...ICON} />,
            roles: all_admin_roles,
          },
          {
            key: "admin-panel",
            page: "admin-panel",
            label: "shell.nav.items.adminSettings",
            icon: <SettingsIcon {...ICON} />,
            roles: all_admin_roles,
          },
          {
            key: "cost-tracking",
            page: "cost-tracking",
            label: "shell.nav.items.costTracking",
            icon: <BarChart3 {...ICON} />,
            roles: all_admin_roles,
          },
          {
            key: "ui-theme",
            page: "ui-theme",
            label: "shell.nav.items.uiTheme",
            icon: <Palette {...ICON} />,
            roles: all_admin_roles,
          },
          {
            key: "telemetry",
            page: "telemetry",
            label: "shell.nav.items.telemetry",
            icon: <Activity {...ICON} />,
            roles: proxyAdminTierRoles,
          },
        ],
      },
    ],
  },
];

const HOME_ROUTE = "home";

export const routeOf = (item: MenuItem): string => item.route ?? item.page;

const CUSTOMER_SUBPAGES = ["customers/settings", "customers/access"] as const;

const routeForPathname = (pathname: string): string =>
  CUSTOMER_SUBPAGES.find((page) => pathname.replace(/\/$/, "").endsWith(`/${page}`)) ??
  (routeSegmentForPathname(pathname) || HOME_ROUTE);

const findParentKey = (route: string): string | null =>
  menuGroups.flatMap((g) => g.items).find((item) => item.children?.some((c) => routeOf(c) === route))?.key ?? null;

const findMenuItemKeys = (
  route: string,
  groups: readonly MenuGroup[],
  fallback: readonly string[],
): readonly string[] => {
  const keys = groups
    .flatMap((group) => group.items.flatMap((item) => [item, ...(item.children ?? [])]))
    .filter((item) => routeOf(item) === route)
    .map((item) => item.key);
  return keys.length > 0 ? keys : fallback;
};

const findMenuItem = (route: string, groups: readonly MenuGroup[]) => {
  for (const { groupLabel, items } of groups) {
    for (const item of items) {
      const match = routeOf(item) === route ? item : item.children?.find((c) => routeOf(c) === route);
      if (match) return { item: match, groupLabel };
    }
  }
};

export { groupText, labelText, sectionText };

// Breadcrumb ("Section" / "Page") for the top bar, derived from the same nav config.
export const getBreadcrumb = (pathname: string): { section: string | null; title: string } => {
  const route = routeForPathname(pathname);
  if (route === "aria") return { section: null, title: "Aria Agent" };
  const match = findMenuItem(route, [...menuGroups, ...customerPortalGroups]);
  return match
    ? { section: sectionText(match.groupLabel), title: labelText(match.item) }
    : { section: null, title: prettify(route) };
};

const groupsOpenFor = (route: string) => {
  const parent = findParentKey(route);
  return new Set(parent ? [parent] : []);
};

const Sidebar_: React.FC<SidebarProps> = ({ enabledPagesInternalUsers }) => {
  const controlPlane = useControlPlane();
  const { userId, accessToken, userRole, isViewOnly } = useAuthorized();
  const { mode: pluginMode } = usePluginMode();
  const { t } = useTranslation();
  const term = useTerminology();
  const labelOf = (item: MenuItem) =>
    typeof item.label === "string" || item.label == null ? term(labelText(item)) : item.label;
  const isOrgAdmin = useIsOrgAdmin();
  const { data: teams } = useTeams({ enabled: !controlPlane || controlPlane.selected !== null });
  const logout = useLogout(accessToken);
  const { state, isMobile, setOpen, setOpenMobile } = useSidebar();
  const collapsed = state === "collapsed" && !isMobile;
  const closeMobileSidebarOnLinkClick = (event: MouseEvent) => {
    if (event.target instanceof Element && event.target.closest("a[href]")) setOpenMobile(false);
  };

  const pathname = usePathname();
  const currentRoute = controlPlane ? controlPlaneRoute(pathname) || HOME_ROUTE : routeForPathname(pathname);
  const selectedKeys =
    currentRoute === "aria"
      ? []
      : findMenuItemKeys(
          currentRoute,
          [...menuGroups, ...customerPortalGroups, controlPlaneMenuGroup],
          controlPlane ? [] : [HOME_ROUTE],
        );

  const [openGroups, setOpenGroups] = useState<Set<string>>(() => groupsOpenFor(currentRoute));

  // Keep the active page's parent group expanded as the user navigates, using the
  // "adjust state during render" pattern rather than an effect (avoids a
  // setState-in-effect render cascade).
  const [prevRoute, setPrevRoute] = useState(currentRoute);
  if (currentRoute !== prevRoute) {
    setPrevRoute(currentRoute);
    const parent = findParentKey(currentRoute);
    if (parent && !openGroups.has(parent)) {
      setOpenGroups((prev) => new Set(prev).add(parent));
    }
  }

  const isTeamAdmin = useMemo(() => isUserTeamAdminForAnyTeam(teams ?? null, userId ?? ""), [teams, userId]);
  const { hasGrant: hasAppGrant } = useGrantedApps();

  const visibleGroups = useMemo(() => {
    if (controlPlane) return controlPlaneMenuGroups(menuGroups, controlPlane, t);
    const context: MenuVisibilityContext = {
      userRole,
      isViewOnly,
      isOrgAdmin,
      isTeamAdmin,
      hasAppGrant,
      enabledPagesInternalUsers,
    };
    return visibleMenuGroups(pluginMode === "customer-portal" ? customerPortalGroups : menuGroups, context);
  }, [
    controlPlane,
    t,
    pluginMode,
    enabledPagesInternalUsers,
    hasAppGrant,
    isOrgAdmin,
    isTeamAdmin,
    isViewOnly,
    userRole,
  ]);

  const setGroupOpen = (key: string, open: boolean) => {
    if (collapsed) {
      setOpen(true);
      setOpenGroups((prev) => new Set(prev).add(key));
      return;
    }
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (open) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  const leafLink = (item: MenuItem) => (
    <Link href={controlPlaneModeHref(uiHref(routeOf(item)), { dataplane: controlPlane?.selected })} />
  );

  const leafContent = (item: MenuItem) => (
    <>
      {item.icon}
      <span className="flex-1 truncate group-data-[collapsible=icon]:hidden">{labelOf(item)}</span>
    </>
  );
  const renderLeaf = (item: MenuItem, nested = false) => (
    <SidebarLeaf
      key={item.key}
      active={selectedKeys.includes(item.key)}
      title={!nested && collapsed ? term(labelText(item)) : undefined}
      link={leafLink(item)}
      nested={nested}
      className={nested ? navMenuSubButtonClassName : navMenuButtonClassName}
    >
      {leafContent(item)}
    </SidebarLeaf>
  );

  const renderItem = (item: MenuItem) => {
    const active = selectedKeys.includes(item.key);
    const title = collapsed ? term(labelText(item)) : undefined;
    if (!item.children?.length) return renderLeaf(item);

    const open = openGroups.has(item.key);
    return (
      <Collapsible
        key={item.key}
        open={open}
        onOpenChange={(next) => setGroupOpen(item.key, next)}
        render={<SidebarMenuItem />}
      >
        <CollapsibleTrigger
          render={<SidebarMenuButton isActive={active} title={title} className={navMenuButtonClassName} />}
        >
          {item.icon}
          <span className="flex-1 truncate group-data-[collapsible=icon]:hidden">{labelOf(item)}</span>
          <ChevronRight
            className={cn(
              "size-4 shrink-0 transition-transform group-data-[collapsible=icon]:hidden",
              open && "rotate-90",
            )}
          />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <SidebarMenuSub className={navMenuSubClassName}>
            {item.children.map((child) => renderLeaf(child, true))}
          </SidebarMenuSub>
        </CollapsibleContent>
      </Collapsible>
    );
  };

  return (
    <Sidebar collapsible="icon" role="complementary" className={shellSidebarClassName}>
      <div className="contents" onClickCapture={closeMobileSidebarOnLinkClick}>
        <SidebarBrand accessToken={accessToken} homeLabel={t("shell.nav.homeLink")} />

        <SidebarGroup className="gap-1 px-3 pt-3 pb-1">
          {!controlPlane && (
            <ViewSwitcher
              collapsed={collapsed}
              className="h-9 w-full max-w-none justify-start shadow-none group-data-[collapsible=icon]:size-9 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0 [&_[data-slot=workspace-label]]:flex-1 [&_[data-slot=workspace-label]]:text-left group-data-[collapsible=icon]:[&_[data-slot=workspace-label]]:hidden"
            />
          )}
          {!controlPlane && <AriaSidebarLink active={currentRoute === "aria"} />}
        </SidebarGroup>
        <SidebarContent>
          <ScrollArea className="min-h-0 flex-1">
            <nav className="flex flex-col gap-0.5 px-3 pb-3">
              {visibleGroups.map((group, gi) => (
                <SidebarGroup key={group.groupLabel} className="gap-0.5 px-0 py-1">
                  {gi > 0 && (
                    <SidebarSeparator
                      aria-hidden
                      className="my-2 hidden data-horizontal:w-auto group-data-[collapsible=icon]:block"
                    />
                  )}
                  <SidebarGroupLabel className="block h-auto pt-3 pb-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase group-data-[collapsible=icon]:hidden">
                    {term(groupText(group.groupLabel))}
                  </SidebarGroupLabel>
                  <SidebarMenu className={navMenuClassName}>{group.items.map((item) => renderItem(item))}</SidebarMenu>
                </SidebarGroup>
              ))}
            </nav>
          </ScrollArea>
        </SidebarContent>

        <SidebarFooter className="flex-none gap-2.5 border-t border-sidebar-border p-3">
          {!controlPlane && isAdminRole(userRole) && (
            <SidebarUsageCard accessToken={accessToken} collapsed={collapsed} onExpandRail={() => setOpen(true)} />
          )}
          <SidebarAccountMenu onLogout={controlPlane?.logout ?? logout} collapsed={collapsed} />
        </SidebarFooter>
      </div>
    </Sidebar>
  );
};

export default Sidebar_;

export { menuGroups };
