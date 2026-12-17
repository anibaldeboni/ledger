import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "cn";
import { Factory, Moon, Package, Scale, Settings as SettingsIcon, ShoppingCart, Sun, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import appIcon from "../../assets/app.png";
import { languageOptions } from "./i18n";
import { Button } from "./components/ui/button";
import { Field, FieldLabel } from "./components/ui/field";
import { NativeSelect } from "./components/ui/native-select";
import { usePrefersDark } from "./lib/hooks";
import { applyTheme, readTheme, resolveTheme, saveTheme, type Theme } from "./lib/theme";
import Clients from "./pages/Clients";
import OrderForm from "./pages/OrderForm";
import Orders from "./pages/Orders";
import ProductionWorkspace from "./pages/ProductionWorkspace";
import Products from "./pages/Products";
import ProductForm from "./pages/ProductForm";
import ReverseSimulator from "./pages/ReverseSimulator";
import Settings from "./pages/Settings";

type View =
  | { page: "products" }
  | { page: "orders" }
  | { page: "orderForm"; orderId?: number }
  | { page: "clients" }
  | { page: "production" }
  | { page: "reverse" }
  | { page: "settings" }
  | { page: "form"; productId?: number };

function NavItem({
  current,
  icon: Icon,
  label,
  onClick,
}: {
  current: boolean;
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="lg"
      className="shrink-0 justify-start gap-3 px-3 text-muted-foreground aria-[current=page]:bg-primary/10 aria-[current=page]:text-primary md:w-full"
      aria-current={current ? "page" : undefined}
      onClick={onClick}
    >
      <Icon aria-hidden="true" />
      <span>{label}</span>
    </Button>
  );
}

export default function App() {
  const [view, setView] = useState<View>({ page: "products" });
  const [theme, setTheme] = useState<Theme>(() => readTheme());
  const { t, i18n } = useTranslation();
  const prefersDark = usePrefersDark();
  const resolved = resolveTheme(theme, prefersDark);
  useEffect(() => {
    applyTheme(resolved);
  }, [resolved]);
  const themeAction = resolved === "dark" ? "theme.switchToLight" : "theme.switchToDark";
  const fillHeight =
    view.page === "products" || view.page === "clients" || view.page === "orders";

  function toggleTheme() {
    const next = resolved === "dark" ? "light" : "dark";
    setTheme(next);
    saveTheme(next);
  }

  return (
    <div className="grid min-h-svh grid-rows-[auto_1fr] bg-background text-foreground md:h-svh md:grid-cols-[15rem_minmax(0,1fr)] md:grid-rows-1 print:block print:h-auto">
      <a
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-3 focus:font-medium focus:text-primary-foreground focus:shadow-lg focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"
        href="#main-content"
      >
        {t("common.skipToContent")}
      </a>
      <nav className="flex min-w-0 flex-col border-b border-sidebar-border bg-sidebar text-sidebar-foreground md:min-h-0 md:border-b-0 md:border-r print:hidden">
        <div className="flex items-center gap-3 px-4 py-3 md:px-5 md:py-5">
          <img
            className="size-10 shrink-0 rounded-lg border border-border bg-white object-contain p-1"
            src={appIcon}
            alt=""
          />
          <span className="truncate bg-linear-to-r from-sidebar-foreground to-primary bg-clip-text text-lg font-semibold tracking-tight text-transparent">
            Ledger
          </span>
        </div>
        <div className="flex min-w-0 gap-2 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col md:overflow-y-auto md:py-1">
          <NavItem
            current={view.page === "products" || view.page === "form"}
            icon={Package}
            label={t("nav.products")}
            onClick={() => setView({ page: "products" })}
          />
          <NavItem
            current={view.page === "orders" || view.page === "orderForm"}
            icon={ShoppingCart}
            label={t("nav.orders")}
            onClick={() => setView({ page: "orders" })}
          />
          <NavItem
            current={view.page === "clients"}
            icon={Users}
            label={t("nav.clients")}
            onClick={() => setView({ page: "clients" })}
          />
          <NavItem
            current={view.page === "production"}
            icon={Factory}
            label={t("nav.production")}
            onClick={() => setView({ page: "production" })}
          />
          <NavItem
            current={view.page === "reverse"}
            icon={Scale}
            label={t("nav.reverse")}
            onClick={() => setView({ page: "reverse" })}
          />
          <NavItem
            current={view.page === "settings"}
            icon={SettingsIcon}
            label={t("nav.settings")}
            onClick={() => setView({ page: "settings" })}
          />
        </div>
        <div className="grid w-full gap-2 px-4 pb-4 md:mt-auto md:px-5 md:pb-5">
          <Button
            type="button"
            variant="ghost"
            size="lg"
            className="w-full justify-start gap-3 px-3 text-muted-foreground"
            aria-label={t(themeAction)}
            onClick={toggleTheme}
          >
            {resolved === "dark" ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
            <span>{t(themeAction)}</span>
          </Button>
          <Field className="w-full max-w-xs gap-1">
            <FieldLabel
              htmlFor="language-select"
              className="font-normal text-muted-foreground"
            >
              {t("language.label")}
            </FieldLabel>
            <NativeSelect
              id="language-select"
              value={i18n.resolvedLanguage ?? i18n.language}
              onChange={(event) => void i18n.changeLanguage(event.target.value)}
            >
              {languageOptions.map(({ code, name }) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
      </nav>
      <main
        id="main-content"
        className={cn(
          "min-h-0 min-w-0 px-4 py-6 sm:px-6 sm:py-8 lg:px-8 print:overflow-visible print:p-0",
          fillHeight ? "md:overflow-hidden" : "md:overflow-y-auto",
        )}
      >
        <div
          className={cn(
            view.page === "production" ? "w-full" : "mx-auto w-full max-w-7xl",
            fillHeight && "md:h-full md:min-h-0",
          )}
        >
          {view.page === "products" ? (
            <Products
              onNew={() => setView({ page: "form" })}
              onEdit={(id) => setView({ page: "form", productId: id })}
            />
          ) : view.page === "form" ? (
            <ProductForm productId={view.productId} onBack={() => setView({ page: "products" })} />
          ) : view.page === "orders" ? (
            <Orders
              onNew={() => setView({ page: "orderForm" })}
              onOpen={(id) => setView({ page: "orderForm", orderId: id })}
            />
          ) : view.page === "orderForm" ? (
            <OrderForm orderId={view.orderId} onBack={() => setView({ page: "orders" })} />
          ) : view.page === "clients" ? (
            <Clients />
          ) : view.page === "production" ? (
            <ProductionWorkspace />
          ) : view.page === "reverse" ? (
            <ReverseSimulator />
          ) : (
            <Settings />
          )}
        </div>
      </main>
    </div>
  );
}
