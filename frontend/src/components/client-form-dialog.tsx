import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { CircleAlert } from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import type { Client } from "../../bindings/ledger/internal/domain/models";
import {
  emptyClientAddress,
  formatDocument,
  formatPhone,
  normalizeDigits,
} from "../lib/clients";
import { useActionError, useSubmission } from "../lib/hooks";
import { Alert, AlertDescription, AlertTitle } from "./ui/alert";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "./ui/field";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { ErrorBanner } from "./error-banner";

type ClientFormState = {
  name: string;
  document: string;
  phone: string;
  zipCode: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
  notes: string;
};

function emptyForm(): ClientFormState {
  return {
    name: "",
    document: "",
    phone: "",
    ...emptyClientAddress(),
    notes: "",
  };
}

function formFromClient(client: Client | null): ClientFormState {
  if (!client) return emptyForm();
  return {
    name: client.name,
    document: client.document ? formatDocument(client.document) : "",
    phone: client.phone ? formatPhone(client.phone) : "",
    zipCode: client.address?.zipCode ?? "",
    street: client.address?.street ?? "",
    number: client.address?.number ?? "",
    complement: client.address?.complement ?? "",
    neighborhood: client.address?.neighborhood ?? "",
    city: client.address?.city ?? "",
    state: client.address?.state ?? "",
    notes: client.notes ?? "",
  };
}

export function ClientFormDialog({
  open,
  client,
  onClose,
  onSaved,
}: {
  open: boolean;
  client?: Client | null;
  onClose: () => void;
  onSaved: (client: Client) => void;
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState<ClientFormState>(() => formFromClient(client ?? null));
  const [nameError, setNameError] = useState(false);
  const [duplicates, setDuplicates] = useState<Client[]>([]);
  const [error, setError, clearError] = useActionError();
  const { busy, run } = useSubmission();

  useEffect(() => {
    if (!open) return;
    setForm(formFromClient(client ?? null));
    setNameError(false);
    setDuplicates([]);
    clearError();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, client]);

  useEffect(() => {
    if (!open) return;
    const digits = normalizeDigits(form.document);
    if (!digits) {
      setDuplicates([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const found = (await LedgerService.FindClientsByDocument(digits)) ?? [];
          if (!cancelled) {
            setDuplicates(found.filter((item) => item.id !== (client?.id ?? 0)));
          }
        } catch {
          if (!cancelled) setDuplicates([]);
        }
      })();
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, form.document, client?.id]);

  function update<K extends keyof ClientFormState>(key: K, value: ClientFormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function save() {
    if (!form.name.trim()) {
      setNameError(true);
      return;
    }
    await run(async () => {
      clearError();
      try {
        const saved = await LedgerService.SaveClient({
          id: client?.id ?? 0,
          name: form.name.trim(),
          document: normalizeDigits(form.document),
          phone: normalizeDigits(form.phone),
          address: {
            zipCode: form.zipCode.trim(),
            street: form.street.trim(),
            number: form.number.trim(),
            complement: form.complement.trim(),
            neighborhood: form.neighborhood.trim(),
            city: form.city.trim(),
            state: form.state.trim(),
          },
          notes: form.notes.trim(),
          createdAt: client?.createdAt ?? "",
          updatedAt: client?.updatedAt ?? "",
        });
        onSaved(saved);
        onClose();
      } catch (e) {
        setError(e);
      }
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="max-h-[min(90vh,44rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {client ? t("clients.form.editTitle") : t("clients.form.newTitle")}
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
              <FieldLabel htmlFor="client-name">{t("clients.form.name")}</FieldLabel>
              <Input
                id="client-name"
                name="client-name"
                autoComplete="off"
                aria-invalid={nameError || undefined}
                value={form.name}
                placeholder={t("clients.form.namePlaceholder")}
                onChange={(event) => {
                  setNameError(false);
                  update("name", event.target.value);
                }}
              />
              {nameError ? (
                <FieldError>{t("clients.form.nameRequired")}</FieldError>
              ) : null}
            </Field>
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="client-document">{t("clients.form.document")}</FieldLabel>
                <Input
                  id="client-document"
                  name="client-document"
                  inputMode="numeric"
                  autoComplete="off"
                  value={form.document}
                  placeholder={t("clients.form.documentPlaceholder")}
                  onChange={(event) => update("document", event.target.value)}
                  onBlur={() =>
                    update("document", formatDocument(form.document))
                  }
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="client-phone">{t("clients.form.phone")}</FieldLabel>
                <Input
                  id="client-phone"
                  name="client-phone"
                  inputMode="tel"
                  autoComplete="off"
                  value={form.phone}
                  placeholder={t("clients.form.phonePlaceholder")}
                  onChange={(event) => update("phone", event.target.value)}
                  onBlur={() => update("phone", formatPhone(form.phone))}
                />
              </Field>
            </FieldGroup>

            {duplicates.length > 0 ? (
              <Alert>
                <CircleAlert aria-hidden="true" />
                <AlertTitle>{t("clients.duplicateTitle")}</AlertTitle>
                <AlertDescription>
                  {t("clients.duplicateWarning", {
                    names: duplicates.map((item) => item.name).join(", "),
                  })}
                </AlertDescription>
              </Alert>
            ) : null}

            <FieldSet className="gap-4">
              <FieldLegend variant="label">{t("clients.form.addressTitle")}</FieldLegend>
              <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="client-zip-code">{t("clients.form.zipCode")}</FieldLabel>
                  <Input
                    id="client-zip-code"
                    name="client-zip-code"
                    inputMode="numeric"
                    autoComplete="off"
                    value={form.zipCode}
                    placeholder={t("clients.form.zipCodePlaceholder")}
                    onChange={(event) => update("zipCode", event.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="client-state">{t("clients.form.state")}</FieldLabel>
                  <Input
                    id="client-state"
                    name="client-state"
                    autoComplete="off"
                    maxLength={2}
                    value={form.state}
                    placeholder={t("clients.form.statePlaceholder")}
                    onChange={(event) => update("state", event.target.value)}
                  />
                </Field>
                <Field className="sm:col-span-2">
                  <FieldLabel htmlFor="client-street">{t("clients.form.street")}</FieldLabel>
                  <Input
                    id="client-street"
                    name="client-street"
                    autoComplete="off"
                    value={form.street}
                    onChange={(event) => update("street", event.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="client-number">{t("clients.form.number")}</FieldLabel>
                  <Input
                    id="client-number"
                    name="client-number"
                    autoComplete="off"
                    value={form.number}
                    onChange={(event) => update("number", event.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="client-complement">
                    {t("clients.form.complement")}
                  </FieldLabel>
                  <Input
                    id="client-complement"
                    name="client-complement"
                    autoComplete="off"
                    value={form.complement}
                    onChange={(event) => update("complement", event.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="client-neighborhood">
                    {t("clients.form.neighborhood")}
                  </FieldLabel>
                  <Input
                    id="client-neighborhood"
                    name="client-neighborhood"
                    autoComplete="off"
                    value={form.neighborhood}
                    onChange={(event) => update("neighborhood", event.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="client-city">{t("clients.form.city")}</FieldLabel>
                  <Input
                    id="client-city"
                    name="client-city"
                    autoComplete="off"
                    value={form.city}
                    onChange={(event) => update("city", event.target.value)}
                  />
                </Field>
              </FieldGroup>
            </FieldSet>

            <Field>
              <FieldLabel htmlFor="client-notes">{t("clients.form.notes")}</FieldLabel>
              <Textarea
                id="client-notes"
                name="client-notes"
                value={form.notes}
                placeholder={t("clients.form.notesPlaceholder")}
                onChange={(event) => update("notes", event.target.value)}
              />
            </Field>
          </FieldGroup>

          {error ? <ErrorBanner>{error}</ErrorBanner> : null}

          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={onClose} disabled={busy}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" size="lg" disabled={busy}>
              {busy ? t("common.saving") : t("common.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
