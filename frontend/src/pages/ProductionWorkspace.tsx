import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs";
import ProductionArchive from "./ProductionArchive";
import ProductionBoard from "./ProductionBoard";
import ProductionReports from "./ProductionReports";
import ProductionSettings from "./ProductionSettings";

export default function ProductionWorkspace() {
  const { t } = useTranslation();
  const [tab, setTab] = useState("board");

  return (
    <Tabs value={tab} onValueChange={setTab} className="w-full">
      <TabsList
        variant="line"
        className="mb-5 h-auto w-fit max-w-full flex-wrap justify-start gap-1 overflow-visible bg-transparent p-1 print:hidden"
        aria-label={t("production.viewTabs")}
      >
        <TabsTrigger value="board">{t("production.boardTab")}</TabsTrigger>
        <TabsTrigger value="archive">{t("production.archiveTab")}</TabsTrigger>
        <TabsTrigger value="reports">{t("production.reportsTab")}</TabsTrigger>
        <TabsTrigger value="settings">{t("settings.title")}</TabsTrigger>
      </TabsList>
      <TabsContent value="board"><ProductionBoard onOpenSettings={() => setTab("settings")} /></TabsContent>
      <TabsContent value="archive" className="mx-auto w-full max-w-7xl"><ProductionArchive /></TabsContent>
      <TabsContent value="reports" className="mx-auto w-full max-w-7xl"><ProductionReports /></TabsContent>
      <TabsContent value="settings" className="mx-auto w-full max-w-7xl"><ProductionSettings /></TabsContent>
    </Tabs>
  );
}
