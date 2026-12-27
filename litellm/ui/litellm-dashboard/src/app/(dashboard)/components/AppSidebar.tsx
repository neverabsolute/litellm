"use client";

import Sidebar from "@/components/LeftNav";
import { useUISettings } from "@/app/(dashboard)/hooks/uiSettings/useUISettings";

const AppSidebar = () => {
  const { data: settings } = useUISettings();
  const values = settings?.values;

  return <Sidebar enabledPagesInternalUsers={values?.enabled_ui_pages_internal_users ?? null} />;
};

export default AppSidebar;
