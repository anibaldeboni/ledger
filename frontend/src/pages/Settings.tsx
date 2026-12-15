import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  ArrowRight,
  CircleAlert,
  CircleCheck,
  CreditCard,
  Globe,
  Landmark,
  Plug,
  Printer,
  ShoppingCart,
  Spool,
  Tags,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import { TaxRegime } from "../../bindings/ledger/internal/domain/models";
import { PageHeader } from "../components/page-header";
import { Button } from "../components/ui/button";
import { fiscalReady } from "../lib/fiscal";
import { useAsync } from "../lib/hooks";
import { CostCategoriesSection } from "./SettingsCostCategories";
import { FilamentsSection } from "./SettingsFilaments";
import { FiscalSection } from "./SettingsFiscal";
import { PrintersSection } from "./SettingsPrinters";
import { MarketplacesSection } from "./SettingsMarketplaces";
import { OrderSettingsSection } from "./SettingsOrders";
import { PaymentMethodsSection } from "./SettingsPaymentMethods";
import { SpoolmanSection } from "./SettingsSpoolman";
import { TariffsSection } from "./SettingsTariffs";

type SectionId =
  | "fiscal"
  | "marketplaces"
  | "orders"
  | "paymentMethods"
  | "printers"
  | "tariffs"
  | "filaments"
  | "spoolman"
  | "categories";

function HubCard({
  icon: Icon,
  title,
  summary,
  onOpen,
}: {
  icon: LucideIcon;
  title: string;
  summary: ReactNode;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex w-full flex-col gap-3 rounded-xl bg-card p-4 text-left ring-1 ring-foreground/10 transition-[background-color,box-shadow] hover:bg-muted/40 hover:ring-foreground/20 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none motion-reduce:transition-none"
    >
      <span className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground transition-colors group-hover:text-foreground motion-reduce:transition-none">
          <Icon aria-hidden="true" className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-heading text-base font-medium">{title}</span>
          <span className="mt-1 block text-sm text-muted-foreground">{summary}</span>
        </span>
      </span>
      <span className="flex items-center gap-1 text-sm font-medium text-primary">
        {t("settings.hub.manage")}
        <ArrowRight
          aria-hidden="true"
          className="size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none"
        />
      </span>
    </button>
  );
}

export default function Settings() {
  const { t } = useTranslation();
  const [section, setSection] = useState<SectionId | null>(null);
  const printers = useAsync(async () => (await LedgerService.ListPrinters()) ?? [], []);
  const tariffs = useAsync(async () => (await LedgerService.ListTariffs()) ?? [], []);
  const filaments = useAsync(async () => (await LedgerService.ListFilaments()) ?? [], []);
  const spoolman = useAsync(async () => (await LedgerService.GetSpoolmanURL()) ?? "", []);
  const categories = useAsync(async () => (await LedgerService.ListCostCategories()) ?? [], []);
  const fiscalProfile = useAsync(async () => LedgerService.GetFiscalProfile(), []);
  const fiscalRates = useAsync(async () => (await LedgerService.ListFiscalRates()) ?? [], []);
  const marketplaces = useAsync(async () => (await LedgerService.ListMarketplaces()) ?? [], []);
  const paymentMethods = useAsync(async () => (await LedgerService.ListPaymentMethods()) ?? [], []);
  const orderCodePrefix = useAsync(async () => (await LedgerService.GetOrderCodePrefix()) ?? "", []);

  if (section !== null) {
    return (
      <div className="flex flex-col gap-4">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-2 w-fit"
          onClick={() => setSection(null)}
        >
          <ArrowLeft data-icon="inline-start" aria-hidden="true" />
          {t("settings.back")}
        </Button>
        {section === "fiscal" ? <FiscalSection profile={fiscalProfile} rates={fiscalRates} /> : null}
        {section === "marketplaces" ? <MarketplacesSection list={marketplaces} /> : null}
        {section === "orders" ? <OrderSettingsSection prefix={orderCodePrefix} /> : null}
        {section === "paymentMethods" ? <PaymentMethodsSection list={paymentMethods} /> : null}
        {section === "printers" ? <PrintersSection list={printers} /> : null}
        {section === "tariffs" ? <TariffsSection list={tariffs} /> : null}
        {section === "filaments" ? <FilamentsSection list={filaments} /> : null}
        {section === "spoolman" ? (
          <SpoolmanSection list={spoolman} onImported={filaments.reload} />
        ) : null}
        {section === "categories" ? <CostCategoriesSection list={categories} /> : null}
      </div>
    );
  }

  const pending = (list: { error: string | null }) => (list.error ? "—" : t("settings.loading"));

  const fiscalData = fiscalProfile.data;
  const fiscalSummary =
    fiscalData === null
      ? pending(fiscalProfile)
      : !fiscalData.regime
        ? t("settings.hub.fiscalNone")
        : `${t(
            fiscalData.regime === TaxRegime.RegimeMEI
              ? "fiscal.regime.mei"
              : "fiscal.regime.simples",
          )} · ${
            fiscalReady(fiscalData, fiscalRates.data ?? [])
              ? t("settings.hub.fiscalComplete")
              : t("settings.hub.fiscalIncomplete")
          }`;

  const paymentMethodCount = paymentMethods.data?.length;
  const paymentMethodSummary =
    paymentMethodCount === undefined
      ? pending(paymentMethods)
      : paymentMethodCount === 0
        ? t("settings.hub.paymentMethodsNone")
        : t("settings.hub.paymentMethodsSummary", { count: paymentMethodCount });

  const orderPrefix = orderCodePrefix.data;
  const orderSummary =
    orderPrefix === null
      ? pending(orderCodePrefix)
      : orderPrefix.trim() === ""
        ? t("settings.hub.ordersNoPrefix")
        : t("settings.hub.ordersSummary", { prefix: orderPrefix });

  const marketplaceCount = marketplaces.data?.length;
  const marketplaceSummary =
    marketplaceCount === undefined
      ? pending(marketplaces)
      : marketplaceCount === 0
        ? t("settings.hub.marketplacesNone")
        : t("settings.hub.marketplacesSummary", { count: marketplaceCount });

  const printerCount = printers.data?.length;
  const printerSummary =
    printerCount === undefined
      ? pending(printers)
      : printerCount === 0
        ? t("settings.hub.printersNone")
        : t("settings.hub.printersSummary", { count: printerCount });

  const tariffCount = tariffs.data?.length;
  const tariffSummary =
    tariffCount === undefined
      ? pending(tariffs)
      : tariffCount === 0
        ? t("settings.hub.tariffsNone")
        : t("settings.hub.tariffsSummary", { count: tariffCount });

  const filamentRows = filaments.data ?? [];
  const filamentCount = filaments.data?.length;
  const spoolmanCount = filamentRows.filter((filament) => filament.source === "spoolman").length;
  const filamentSummary =
    filamentCount === undefined
      ? pending(filaments)
      : filamentCount === 0
        ? t("settings.hub.filamentsNone")
        : `${t("settings.hub.filamentsSummary", { count: filamentCount })}${
            spoolmanCount > 0
              ? ` · ${t("settings.hub.filamentsSpoolman", { count: spoolmanCount })}`
              : ""
          }`;

  const spoolmanConfigured = (spoolman.data ?? "").trim().length > 0;
  const spoolmanSummary =
    spoolman.data === null ? (
      pending(spoolman)
    ) : (
      <span className="inline-flex items-center gap-1.5">
        {spoolmanConfigured ? (
          <CircleCheck aria-hidden="true" className="size-4 text-success" />
        ) : (
          <CircleAlert aria-hidden="true" className="size-4" />
        )}
        {spoolmanConfigured
          ? t("settings.hub.spoolmanConfigured")
          : t("settings.hub.spoolmanUnconfigured")}
      </span>
    );

  const categoryCount = categories.data?.length;
  const categorySummary =
    categoryCount === undefined
      ? pending(categories)
      : categoryCount === 0
        ? t("settings.hub.categoriesNone")
        : t("settings.hub.categoriesSummary", { count: categoryCount });

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t("settings.title")} description={t("settings.description")} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <HubCard
          icon={Landmark}
          title={t("settings.fiscal.title")}
          summary={fiscalSummary}
          onOpen={() => setSection("fiscal")}
        />
        <HubCard
          icon={Globe}
          title={t("settings.marketplaces.title")}
          summary={marketplaceSummary}
          onOpen={() => setSection("marketplaces")}
        />
        <HubCard
          icon={CreditCard}
          title={t("settings.paymentMethods.title")}
          summary={paymentMethodSummary}
          onOpen={() => setSection("paymentMethods")}
        />
        <HubCard
          icon={ShoppingCart}
          title={t("settings.orders.title")}
          summary={orderSummary}
          onOpen={() => setSection("orders")}
        />
        <HubCard
          icon={Printer}
          title={t("settings.printers.title")}
          summary={printerSummary}
          onOpen={() => setSection("printers")}
        />
        <HubCard
          icon={Zap}
          title={t("settings.tariffs.title")}
          summary={tariffSummary}
          onOpen={() => setSection("tariffs")}
        />
        <HubCard
          icon={Spool}
          title={t("settings.filaments.title")}
          summary={filamentSummary}
          onOpen={() => setSection("filaments")}
        />
        <HubCard
          icon={Plug}
          title={t("settings.spoolman.title")}
          summary={spoolmanSummary}
          onOpen={() => setSection("spoolman")}
        />
        <HubCard
          icon={Tags}
          title={t("settings.categories.title")}
          summary={categorySummary}
          onOpen={() => setSection("categories")}
        />
      </div>
    </div>
  );
}
