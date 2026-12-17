import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CreditCard, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import type { PaymentMethod } from "../../bindings/ledger/internal/domain/models";
import { CurrencyInput } from "../components/currency-input";
import { ErrorBanner } from "../components/error-banner";
import { HelpTooltip } from "../components/help-tooltip";
import { PageHeader } from "../components/page-header";
import { PercentInput } from "../components/percent-input";
import { StatePanel } from "../components/state-panel";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "../components/ui/field";
import { Input } from "../components/ui/input";
import { Switch } from "../components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui/table";
import { brl, pct } from "../lib/format";
import { useActionError, useSubmission } from "../lib/hooks";
import type { Async } from "../lib/hooks";
import type { BasisPoints, Cents } from "../lib/money";
import { ConfirmDelete, RowActions, SectionEmpty, TableSurface } from "./settings-shared";

type PaymentMethodForm = {
  id: number;
  name: string;
  fixedFeePerOrder: Cents;
  paymentGatewayRate: BasisPoints;
  anticipationFee: Cents;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
};

function emptyForm(): PaymentMethodForm {
  return {
    id: 0,
    name: "",
    fixedFeePerOrder: 0,
    paymentGatewayRate: 0,
    anticipationFee: 0,
    isDefault: false,
    createdAt: "",
    updatedAt: "",
  };
}

function formFromMethod(method: PaymentMethod): PaymentMethodForm {
  return {
    id: method.id,
    name: method.name,
    fixedFeePerOrder: method.fixedFeePerOrder,
    paymentGatewayRate: method.paymentGatewayRate,
    anticipationFee: method.anticipationFee,
    isDefault: method.isDefault,
    createdAt: method.createdAt,
    updatedAt: method.updatedAt,
  };
}

export function PaymentMethodsSection({ list }: { list: Async<PaymentMethod[]> }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const rows = list.data ?? [];
  const [form, setForm] = useState<PaymentMethodForm | null>(null);
  const [nameError, setNameError] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<PaymentMethod | null>(null);
  const [err, setErr, clearErr] = useActionError();
  const { busy, run } = useSubmission();

  function openCreate() {
    clearErr();
    setNameError(false);
    setForm(emptyForm());
  }

  function openEdit(method: PaymentMethod) {
    clearErr();
    setNameError(false);
    setForm(formFromMethod(method));
  }

  function closeForm() {
    setForm(null);
    setNameError(false);
  }

  function feeSummary(method: PaymentMethod): string {
    const parts = [
      `${t("settings.paymentMethods.feeFixedShort")}: ${brl(method.fixedFeePerOrder, locale)}`,
    ];
    if (method.paymentGatewayRate > 0) {
      parts.push(
        `${t("settings.paymentMethods.feeGatewayShort")}: ${pct(method.paymentGatewayRate, locale)}`,
      );
    }
    if (method.anticipationFee > 0) {
      parts.push(
        `${t("settings.paymentMethods.feeAnticipationShort")}: ${brl(method.anticipationFee, locale)}`,
      );
    }
    return parts.join(" · ");
  }

  async function save() {
    if (!form) return;
    if (!form.name.trim()) {
      setNameError(true);
      return;
    }
    await run(async () => {
      clearErr();
      try {
        await LedgerService.SavePaymentMethod({
          id: form.id,
          name: form.name.trim(),
          fixedFeePerOrder: form.fixedFeePerOrder,
          paymentGatewayRate: form.paymentGatewayRate,
          anticipationFee: form.anticipationFee,
          isDefault: form.isDefault,
          createdAt: form.createdAt,
          updatedAt: form.updatedAt,
        });
        closeForm();
        list.reload();
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        if (message === "O nome do meio de pagamento é obrigatório.") {
          setNameError(true);
        } else {
          setErr(e);
        }
      }
    });
  }

  async function remove() {
    const method = pendingDelete;
    if (!method) return;
    setPendingDelete(null);
    await run(async () => {
      clearErr();
      try {
        await LedgerService.DeletePaymentMethod(method.id);
        list.reload();
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        if (message.includes("vinculado a um pedido")) {
          setErr(t("settings.paymentMethods.inUseError"));
        } else {
          setErr(e);
        }
      }
    });
  }

  async function makeDefault(method: PaymentMethod) {
    await run(async () => {
      clearErr();
      try {
        await LedgerService.SavePaymentMethod({ ...method, isDefault: true });
        list.reload();
      } catch (e) {
        setErr(e);
      }
    });
  }

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2.5">
            <CreditCard aria-hidden="true" className="size-6 text-muted-foreground" />
            {t("settings.paymentMethods.title")}
          </span>
        }
        description={t("settings.paymentMethods.description")}
        actions={
          <Button type="button" size="lg" onClick={openCreate}>
            <Plus data-icon="inline-start" aria-hidden="true" />
            {t("settings.paymentMethods.add")}
          </Button>
        }
      />

      <div className="flex flex-col gap-4">
        {err && !form ? <ErrorBanner>{err}</ErrorBanner> : null}
        {list.error ? <ErrorBanner>{list.error}</ErrorBanner> : null}
        {list.loading && !list.data ? (
          <StatePanel message={t("settings.loading")} busy />
        ) : rows.length === 0 ? (
          <SectionEmpty
            icon={CreditCard}
            title={t("settings.paymentMethods.empty")}
            description={t("settings.paymentMethods.emptyHint")}
          />
        ) : (
          <TableSurface className="overflow-hidden">
            <Table className="min-w-[36rem]">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("settings.paymentMethods.table.name")}</TableHead>
                  <TableHead>{t("settings.paymentMethods.table.fees")}</TableHead>
                  <TableHead className="w-14" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((method) => (
                  <TableRow key={method.id}>
                    <TableCell className="font-medium">
                      <div className="flex flex-wrap items-center gap-2">
                        {method.name}
                        {method.isDefault ? (
                          <Badge variant="secondary">
                            {t("settings.paymentMethods.defaultBadge")}
                          </Badge>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-normal text-muted-foreground">
                      {feeSummary(method)}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end">
                        <RowActions
                          label={t("settings.rowActions", { item: method.name })}
                          actions={[
                            ...(method.isDefault
                              ? []
                              : [
                                  {
                                    label: t("settings.paymentMethods.makeDefault"),
                                    icon: Star,
                                    onSelect: () => void makeDefault(method),
                                  },
                                ]),
                            {
                              label: t("common.edit"),
                              icon: Pencil,
                              onSelect: () => openEdit(method),
                            },
                            {
                              label: t("common.delete"),
                              icon: Trash2,
                              onSelect: () => setPendingDelete(method),
                              destructive: true,
                            },
                          ]}
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableSurface>
        )}
      </div>

      <Dialog
        open={form !== null}
        onOpenChange={(open) => {
          if (!open) closeForm();
        }}
      >
        <DialogContent className="max-h-[min(90vh,42rem)] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-1.5">
              {form?.id
                ? t("settings.paymentMethods.editTitle")
                : t("settings.paymentMethods.newTitle")}
              <HelpTooltip>{t("settings.paymentMethods.ratesHint")}</HelpTooltip>
            </DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <FieldGroup className="gap-4">
              <Field data-invalid={nameError || undefined}>
                <FieldLabel htmlFor="payment-method-name">
                  {t("settings.paymentMethods.name")}
                </FieldLabel>
                <Input
                  id="payment-method-name"
                  name="payment-method-name"
                  autoComplete="off"
                  aria-invalid={nameError || undefined}
                  value={form?.name ?? ""}
                  placeholder={t("settings.paymentMethods.namePlaceholder")}
                  onChange={(event) => {
                    setNameError(false);
                    setForm((current) =>
                      current ? { ...current, name: event.target.value } : current,
                    );
                  }}
                />
                {nameError ? <FieldError>{t("settings.nameRequired")}</FieldError> : null}
              </Field>
              <Field>
                <FieldLabel htmlFor="payment-method-fixed-fee">
                  {t("settings.paymentMethods.fixedFeePerOrder")}
                </FieldLabel>
                <CurrencyInput
                  id="payment-method-fixed-fee"
                  name="payment-method-fixed-fee"
                  value={form?.fixedFeePerOrder ?? 0}
                  onValueChange={(value) =>
                    setForm((current) =>
                      current ? { ...current, fixedFeePerOrder: value } : current,
                    )
                  }
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="payment-method-gateway-rate">
                  {t("settings.paymentMethods.paymentGatewayRate")}
                </FieldLabel>
                <PercentInput
                  id="payment-method-gateway-rate"
                  name="payment-method-gateway-rate"
                  value={form?.paymentGatewayRate ?? 0}
                  onValueChange={(value) =>
                    setForm((current) =>
                      current ? { ...current, paymentGatewayRate: value } : current,
                    )
                  }
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="payment-method-anticipation">
                  {t("settings.paymentMethods.anticipationFee")}
                </FieldLabel>
                <CurrencyInput
                  id="payment-method-anticipation"
                  name="payment-method-anticipation"
                  value={form?.anticipationFee ?? 0}
                  onValueChange={(value) =>
                    setForm((current) =>
                      current ? { ...current, anticipationFee: value } : current,
                    )
                  }
                />
              </Field>
              <Field orientation="horizontal">
                <Switch
                  id="payment-method-default"
                  checked={form?.isDefault ?? false}
                  onCheckedChange={(checked) =>
                    setForm((current) =>
                      current ? { ...current, isDefault: checked } : current,
                    )
                  }
                />
                <FieldLabel htmlFor="payment-method-default">
                  {t("settings.paymentMethods.isDefault")}
                </FieldLabel>
              </Field>
            </FieldGroup>

            {err ? <FieldError>{err}</FieldError> : null}

            <DialogFooter>
              <Button type="button" variant="outline" size="lg" onClick={closeForm} disabled={busy}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" size="lg" disabled={busy}>
                {busy ? t("common.saving") : t("common.save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDelete
        open={pendingDelete !== null}
        name={pendingDelete?.name ?? ""}
        busy={busy}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void remove()}
      />
    </>
  );
}
