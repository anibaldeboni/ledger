import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pencil, Plus, Star, Store, Trash2 } from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import {
  SalesChannelType,
  type Marketplace,
  type SalesChannel,
} from "../../bindings/ledger/internal/domain/models";
import { CurrencyInput } from "../components/currency-input";
import { ErrorBanner } from "../components/error-banner";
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
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "../components/ui/field";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import { Switch } from "../components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui/table";
import { useActionError, useSubmission } from "../lib/hooks";
import type { Async } from "../lib/hooks";
import { brl, pct } from "../lib/format";
import type { BasisPoints, Cents } from "../lib/money";
import { channelTypeKey, isMarketplaceChannel } from "../lib/orders";
import { ConfirmDelete, RowActions, SectionEmpty, TableSurface } from "./settings-shared";

type ChannelForm = {
  id: number;
  name: string;
  channelType: SalesChannelType;
  marketplaceId: number;
  fixedFeePerOrder: Cents;
  paymentGatewayRate: BasisPoints;
  anticipationFee: Cents;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
};

function emptyForm(): ChannelForm {
  return {
    id: 0,
    name: "",
    channelType: SalesChannelType.SalesChannelDirectPixCash,
    marketplaceId: 0,
    fixedFeePerOrder: 0,
    paymentGatewayRate: 0,
    anticipationFee: 0,
    isDefault: false,
    createdAt: "",
    updatedAt: "",
  };
}

function formFromChannel(channel: SalesChannel): ChannelForm {
  return {
    id: channel.id,
    name: channel.name,
    channelType: channel.channelType,
    marketplaceId: channel.marketplaceId,
    fixedFeePerOrder: channel.fixedFeePerOrder,
    paymentGatewayRate: channel.paymentGatewayRate,
    anticipationFee: channel.anticipationFee,
    isDefault: channel.isDefault,
    createdAt: channel.createdAt,
    updatedAt: channel.updatedAt,
  };
}

export function SalesChannelsSection({
  list,
  marketplaces,
}: {
  list: Async<SalesChannel[]>;
  marketplaces: Async<Marketplace[]>;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const rows = list.data ?? [];
  const marketplaceList = marketplaces.data ?? [];
  const marketplaceById = new Map(marketplaceList.map((item) => [item.id, item]));
  const [form, setForm] = useState<ChannelForm | null>(null);
  const [nameError, setNameError] = useState(false);
  const [marketplaceError, setMarketplaceError] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<SalesChannel | null>(null);
  const [err, setErr, clearErr] = useActionError();
  const { busy, run } = useSubmission();

  function openCreate() {
    clearErr();
    setNameError(false);
    setMarketplaceError(false);
    setForm(emptyForm());
  }

  function openEdit(channel: SalesChannel) {
    clearErr();
    setNameError(false);
    setMarketplaceError(false);
    setForm(formFromChannel(channel));
  }

  function closeForm() {
    setForm(null);
    setNameError(false);
    setMarketplaceError(false);
  }

  function changeType(channelType: SalesChannelType) {
    setMarketplaceError(false);
    setForm((current) => {
      if (!current) return current;
      return {
        ...current,
        channelType,
        marketplaceId: channelType === SalesChannelType.SalesChannelMarketplace ? current.marketplaceId : 0,
        fixedFeePerOrder: channelType === SalesChannelType.SalesChannelMarketplace ? 0 : current.fixedFeePerOrder,
        paymentGatewayRate: channelType === SalesChannelType.SalesChannelDirectCardLink ? current.paymentGatewayRate : 0,
        anticipationFee: channelType === SalesChannelType.SalesChannelDirectCardLink ? current.anticipationFee : 0,
      };
    });
  }

  function feeSummary(channel: SalesChannel): string {
    if (isMarketplaceChannel(channel)) {
      return t("settings.channels.marketplaceEngineShort");
    }
    const parts: string[] = [];
    if (channel.fixedFeePerOrder > 0) {
      parts.push(`${t("settings.channels.feeFixedShort")}: ${brl(channel.fixedFeePerOrder, locale)}`);
    }
    if (channel.paymentGatewayRate > 0) {
      parts.push(`${t("settings.channels.feeGatewayShort")}: ${pct(channel.paymentGatewayRate, locale)}`);
    }
    if (channel.anticipationFee > 0) {
      parts.push(`${t("settings.channels.feeAnticipationShort")}: ${brl(channel.anticipationFee, locale)}`);
    }
    return parts.length > 0 ? parts.join(" · ") : t("settings.channels.noFees");
  }

  async function save() {
    if (!form) return;
    if (!form.name.trim()) {
      setNameError(true);
      return;
    }
    if (
      form.channelType === SalesChannelType.SalesChannelMarketplace &&
      form.marketplaceId <= 0
    ) {
      setMarketplaceError(true);
      return;
    }
    const isMarketplace = form.channelType === SalesChannelType.SalesChannelMarketplace;
    const isCard = form.channelType === SalesChannelType.SalesChannelDirectCardLink;
    await run(async () => {
      clearErr();
      try {
        await LedgerService.SaveSalesChannel({
          id: form.id,
          name: form.name.trim(),
          channelType: form.channelType,
          marketplaceId: isMarketplace ? form.marketplaceId : 0,
          fixedFeePerOrder: isMarketplace ? 0 : form.fixedFeePerOrder,
          paymentGatewayRate: isMarketplace || !isCard ? 0 : form.paymentGatewayRate,
          anticipationFee: isMarketplace || !isCard ? 0 : form.anticipationFee,
          isDefault: form.isDefault,
          createdAt: form.createdAt,
          updatedAt: form.updatedAt,
        });
        closeForm();
        list.reload();
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        if (message === "O nome do canal de venda é obrigatório.") setNameError(true);
        else if (message === "Selecione o marketplace do canal de venda.") setMarketplaceError(true);
        else setErr(e);
      }
    });
  }

  async function remove() {
    const channel = pendingDelete;
    if (!channel) return;
    setPendingDelete(null);
    await run(async () => {
      clearErr();
      try {
        await LedgerService.DeleteSalesChannel(channel.id);
        list.reload();
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        if (message.includes("vinculado a um pedido")) {
          setErr(t("settings.channels.inUseError"));
        } else {
          setErr(e);
        }
      }
    });
  }

  async function makeDefault(channel: SalesChannel) {
    await run(async () => {
      clearErr();
      try {
        await LedgerService.SaveSalesChannel({ ...channel, isDefault: true });
        list.reload();
      } catch (e) {
        setErr(e);
      }
    });
  }

  const isMarketplaceForm =
    form?.channelType === SalesChannelType.SalesChannelMarketplace;
  const isCardForm = form?.channelType === SalesChannelType.SalesChannelDirectCardLink;

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2.5">
            <Store aria-hidden="true" className="size-6 text-muted-foreground" />
            {t("settings.channels.title")}
          </span>
        }
        description={t("settings.channels.description")}
        actions={
          <Button type="button" size="lg" onClick={openCreate}>
            <Plus data-icon="inline-start" aria-hidden="true" />
            {t("settings.channels.add")}
          </Button>
        }
      />
      <p className="text-sm text-muted-foreground">{t("settings.channels.marketplaceEngineHint")}</p>

      <div className="flex flex-col gap-4">
        {err && !form ? <ErrorBanner>{err}</ErrorBanner> : null}
        {list.error ? <ErrorBanner>{list.error}</ErrorBanner> : null}
        {list.loading && !list.data ? (
          <StatePanel message={t("settings.loading")} busy />
        ) : rows.length === 0 ? (
          <SectionEmpty
            icon={Store}
            title={t("settings.channels.empty")}
            description={t("settings.channels.emptyHint")}
          />
        ) : (
          <TableSurface className="overflow-hidden">
            <Table className="min-w-[44rem]">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("settings.channels.table.name")}</TableHead>
                  <TableHead className="w-48">{t("settings.channels.table.type")}</TableHead>
                  <TableHead className="w-44">{t("settings.channels.table.marketplace")}</TableHead>
                  <TableHead>{t("settings.channels.table.fees")}</TableHead>
                  <TableHead className="w-14" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((channel) => (
                  <TableRow key={channel.id}>
                    <TableCell className="font-medium">
                      <div className="flex flex-wrap items-center gap-2">
                        {channel.name}
                        {channel.isDefault ? (
                          <Badge variant="secondary">{t("settings.channels.defaultBadge")}</Badge>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell>{t(channelTypeKey(channel.channelType))}</TableCell>
                    <TableCell>
                      {isMarketplaceChannel(channel)
                        ? marketplaceById.get(channel.marketplaceId)?.name ??
                          `#${channel.marketplaceId}`
                        : "—"}
                    </TableCell>
                    <TableCell className="whitespace-normal text-muted-foreground">
                      {feeSummary(channel)}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end">
                        <RowActions
                          label={t("settings.rowActions", { item: channel.name })}
                          actions={[
                            ...(channel.isDefault
                              ? []
                              : [
                                  {
                                    label: t("settings.channels.makeDefault"),
                                    icon: Star,
                                    onSelect: () => void makeDefault(channel),
                                  },
                                ]),
                            {
                              label: t("common.edit"),
                              icon: Pencil,
                              onSelect: () => openEdit(channel),
                            },
                            {
                              label: t("common.delete"),
                              icon: Trash2,
                              onSelect: () => setPendingDelete(channel),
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
            <DialogTitle>
              {form?.id
                ? t("settings.channels.editTitle")
                : t("settings.channels.newTitle")}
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
                <FieldLabel htmlFor="sales-channel-name">
                  {t("settings.channels.name")}
                </FieldLabel>
                <Input
                  id="sales-channel-name"
                  name="sales-channel-name"
                  autoComplete="off"
                  aria-invalid={nameError || undefined}
                  value={form?.name ?? ""}
                  placeholder={t("settings.channels.namePlaceholder")}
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
                <FieldLabel htmlFor="sales-channel-type">
                  {t("settings.channels.type")}
                </FieldLabel>
                <NativeSelect
                  id="sales-channel-type"
                  name="sales-channel-type"
                  value={form?.channelType ?? SalesChannelType.SalesChannelDirectPixCash}
                  onChange={(event) =>
                    changeType(event.target.value as SalesChannelType)
                  }
                >
                  <option value={SalesChannelType.SalesChannelMarketplace}>
                    {t("settings.channels.typeMarketplace")}
                  </option>
                  <option value={SalesChannelType.SalesChannelDirectPixCash}>
                    {t("settings.channels.typePixCash")}
                  </option>
                  <option value={SalesChannelType.SalesChannelDirectCardLink}>
                    {t("settings.channels.typeCardLink")}
                  </option>
                </NativeSelect>
              </Field>

              {isMarketplaceForm ? (
                <>
                  <Field data-invalid={marketplaceError || undefined}>
                    <FieldLabel htmlFor="sales-channel-marketplace">
                      {t("settings.channels.marketplace")}
                    </FieldLabel>
                    <NativeSelect
                      id="sales-channel-marketplace"
                      name="sales-channel-marketplace"
                      aria-invalid={marketplaceError || undefined}
                      value={form?.marketplaceId ?? 0}
                      onChange={(event) => {
                        setMarketplaceError(false);
                        setForm((current) =>
                          current
                            ? { ...current, marketplaceId: Number(event.target.value) }
                            : current,
                        );
                      }}
                    >
                      <option value={0}>{t("settings.channels.chooseMarketplace")}</option>
                      {marketplaceList.map((marketplace) => (
                        <option key={marketplace.id} value={marketplace.id}>
                          {marketplace.name}
                        </option>
                      ))}
                    </NativeSelect>
                    {marketplaceError ? (
                      <FieldError>{t("settings.channels.marketplaceRequired")}</FieldError>
                    ) : null}
                  </Field>
                  <FieldDescription>{t("settings.channels.marketplaceEngineHint")}</FieldDescription>
                </>
              ) : (
                <>
                  <FieldDescription>{t("settings.channels.directEngineHint")}</FieldDescription>
                  <Field>
                    <FieldLabel htmlFor="sales-channel-fixed-fee">
                      {t("settings.channels.fixedFeePerOrder")}
                    </FieldLabel>
                    <CurrencyInput
                      id="sales-channel-fixed-fee"
                      name="sales-channel-fixed-fee"
                      value={form?.fixedFeePerOrder ?? 0}
                      onValueChange={(value) =>
                        setForm((current) =>
                          current ? { ...current, fixedFeePerOrder: value } : current,
                        )
                      }
                    />
                  </Field>
                  {isCardForm ? (
                    <>
                      <Field>
                        <FieldLabel htmlFor="sales-channel-gateway-rate">
                          {t("settings.channels.paymentGatewayRate")}
                        </FieldLabel>
                        <PercentInput
                          id="sales-channel-gateway-rate"
                          name="sales-channel-gateway-rate"
                          value={form?.paymentGatewayRate ?? 0}
                          onValueChange={(value) =>
                            setForm((current) =>
                              current ? { ...current, paymentGatewayRate: value } : current,
                            )
                          }
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="sales-channel-anticipation">
                          {t("settings.channels.anticipationFee")}
                        </FieldLabel>
                        <CurrencyInput
                          id="sales-channel-anticipation"
                          name="sales-channel-anticipation"
                          value={form?.anticipationFee ?? 0}
                          onValueChange={(value) =>
                            setForm((current) =>
                              current ? { ...current, anticipationFee: value } : current,
                            )
                          }
                        />
                      </Field>
                    </>
                  ) : null}
                  <FieldDescription>{t("settings.channels.ratesHint")}</FieldDescription>
                </>
              )}

              <Field orientation="horizontal">
                <Switch
                  id="sales-channel-default"
                  checked={form?.isDefault ?? false}
                  onCheckedChange={(checked) =>
                    setForm((current) =>
                      current ? { ...current, isDefault: checked } : current,
                    )
                  }
                />
                <FieldLabel htmlFor="sales-channel-default">
                  {t("settings.channels.isDefault")}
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
