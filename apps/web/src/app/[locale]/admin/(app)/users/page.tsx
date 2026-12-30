"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { FaKey, FaPen, FaPlus, FaTrashCan, FaUserPlus } from "react-icons/fa6";
import { LOCALES, LOCALE_INFO, PERMISSIONS, type Locale, type PageMeta } from "@arya-hms/shared";
import { useMe } from "@/lib/api/auth";
import { useDeleteRole, useDeleteUser, usePermissionCatalog, useResetPassword, useRoles, useSaveRole, useSaveUser, useUsers, type RoleRow, type UserRow } from "@/lib/api/admin";
import { useRuntimeMessage } from "@/lib/use-message";
import { dateTimeLabel, digitsFor } from "@/lib/format";
import { useFieldErrors } from "@/components/admin/clinic/use-field-errors";
import { Badge } from "@/components/admin/ui/badge";
import { Button, IconButton } from "@/components/admin/ui/button";
import { Card, PageHeader } from "@/components/admin/ui/card";
import { Dialog } from "@/components/admin/ui/dialog";
import { FieldError, FieldHint, Input, Label, Select, Switch, Textarea } from "@/components/admin/ui/field";
import { PasswordInput } from "@/components/admin/ui/password-input";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/admin/ui/states";
import { Tabs } from "@/components/admin/ui/tabs";
import { useToast } from "@/components/admin/ui/toast";

/** Permission checkboxes grouped like the role matrix. */
function PermissionPicker({ value, onChange, idPrefix, inherited = [] }: { value: string[]; onChange: (v: string[]) => void; idPrefix: string; inherited?: string[] }) {
  const tg = useTranslations("permissionGroups");
  const catalog = usePermissionCatalog();
  const groups = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const p of catalog.data ?? []) m.set(p.group, [...(m.get(p.group) ?? []), p.key]);
    return [...m];
  }, [catalog.data]);
  if (catalog.isPending) return <LoadingBlock rows={3} />;
  const set = new Set(value);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {groups.map(([group, keys]) => (
        <fieldset key={group} className="glass-subtle rounded-2xl p-3">
          <legend className="px-1 text-xs font-semibold text-muted">{tg.has(group as "cms") ? tg(group as "cms") : group}</legend>
          <ul className="space-y-1">
            {keys.map((k) => {
              const viaRole = inherited.includes(k);
              return (
                <li key={k}>
                  <label className="flex items-center gap-2 text-sm" htmlFor={`${idPrefix}-${k}`}>
                    <input
                      id={`${idPrefix}-${k}`}
                      type="checkbox"
                      className="h-4 w-4 accent-[var(--primary)]"
                      checked={set.has(k) || viaRole}
                      disabled={viaRole}
                      onChange={(e) => onChange(e.target.checked ? [...value, k] : value.filter((x) => x !== k))}
                    />
                    <code dir="ltr" className="text-xs">
                      {k}
                    </code>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ))}
    </div>
  );
}

function UserDialog({ user, onClose }: { user?: UserRow; onClose: () => void }) {
  const t = useTranslations("users");
  const toast = useToast();
  const roles = useRoles();
  const save = useSaveUser();
  const fe = useFieldErrors();
  const [v, setV] = useState({
    email: user?.email ?? "",
    fullName: user?.fullName ?? "",
    password: "",
    locale: (user?.locale ?? "fa") as Locale,
    isActive: user?.isActive ?? true,
    roleIds: user?.roles.map((r) => r.id) ?? [],
    extraPermissions: user?.extraPermissions ?? [],
  });
  const set = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));
  const inherited = [...new Set((roles.data ?? []).filter((r) => v.roleIds.includes(r.id)).flatMap((r) => r.permissions))];

  const submit = async () => {
    fe.clear();
    try {
      await save.mutateAsync(
        user
          ? { id: user.id, body: { fullName: v.fullName, locale: v.locale, isActive: v.isActive, roleIds: v.roleIds, extraPermissions: v.extraPermissions.filter((p) => !inherited.includes(p)) } }
          : { body: { email: v.email, fullName: v.fullName, password: v.password, locale: v.locale, roleIds: v.roleIds, extraPermissions: v.extraPermissions } },
      );
      toast("success", t("saved"));
      onClose();
    } catch (err) {
      fe.take(err);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      size="xl"
      title={user ? t("editUser") : t("newUser")}
      description={user?.email}
      footer={
        <>
          <Button onClick={onClose}>{t("cancel")}</Button>
          <Button variant="primary" onClick={submit} loading={save.isPending}>
            {t("save")}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          {user ? null : (
            <div>
              <Label htmlFor="u-email" required>
                {t("email")}
              </Label>
              <Input id="u-email" type="email" dir="ltr" autoComplete="off" value={v.email} onChange={(e) => set({ email: e.target.value })} aria-invalid={!!fe.errors.email || undefined} />
              <FieldError>{fe.errors.email}</FieldError>
            </div>
          )}
          <div>
            <Label htmlFor="u-name" required>
              {t("fullName")}
            </Label>
            <Input id="u-name" data-autofocus value={v.fullName} onChange={(e) => set({ fullName: e.target.value })} aria-invalid={!!fe.errors.fullName || undefined} />
            <FieldError>{fe.errors.fullName}</FieldError>
          </div>
          {user ? null : (
            <div>
              <Label htmlFor="u-pass" required>
                {t("password")}
              </Label>
              <PasswordInput id="u-pass" autoComplete="new-password" value={v.password} onChange={(e) => set({ password: e.target.value })} aria-invalid={!!fe.errors.password || undefined} />
              <FieldHint>{t("passwordHint")}</FieldHint>
              <FieldError>{fe.errors.password}</FieldError>
            </div>
          )}
          <div>
            <Label htmlFor="u-locale">{t("language")}</Label>
            <Select id="u-locale" value={v.locale} onChange={(e) => set({ locale: e.target.value as Locale })}>
              {LOCALES.map((l) => (
                <option key={l} value={l}>
                  {LOCALE_INFO[l].nativeName}
                </option>
              ))}
            </Select>
          </div>
          {user ? (
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <Switch checked={v.isActive} onChange={(x) => set({ isActive: x })} label={t("active")} />
              {t("activeHelp")}
            </label>
          ) : null}
        </div>
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">{t("roles")}</legend>
          <div className="flex flex-wrap gap-2">
            {(roles.data ?? []).map((r) => (
              <label key={r.id} className="glass-subtle flex items-center gap-2 rounded-full px-3 py-1.5 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[var(--primary)]"
                  checked={v.roleIds.includes(r.id)}
                  onChange={(e) => set({ roleIds: e.target.checked ? [...v.roleIds, r.id] : v.roleIds.filter((x) => x !== r.id) })}
                />
                {r.name}
              </label>
            ))}
          </div>
          <FieldError>{fe.errors.roleIds}</FieldError>
        </fieldset>
        <details>
          <summary className="cursor-pointer text-sm font-semibold">{t("extraPermissions")}</summary>
          <p className="my-2 text-xs text-muted">{t("extraPermissionsHelp")}</p>
          <PermissionPicker idPrefix="u-perm" value={v.extraPermissions} inherited={inherited} onChange={(x) => set({ extraPermissions: x })} />
        </details>
        <FieldError>{fe.formError}</FieldError>
      </div>
    </Dialog>
  );
}

function ResetDialog({ user, onClose }: { user: UserRow; onClose: () => void }) {
  const t = useTranslations("users");
  const toast = useToast();
  const reset = useResetPassword();
  const fe = useFieldErrors();
  const [pw, setPw] = useState("");
  return (
    <Dialog
      open
      onClose={onClose}
      title={t("resetPassword")}
      description={`${user.fullName} · ${user.email}`}
      footer={
        <>
          <Button onClick={onClose}>{t("cancel")}</Button>
          <Button
            variant="primary"
            loading={reset.isPending}
            onClick={async () => {
              fe.clear();
              try {
                await reset.mutateAsync({ id: user.id, newPassword: pw });
                toast("success", t("passwordReset"));
                onClose();
              } catch (err) {
                fe.take(err);
              }
            }}
          >
            {t("resetPassword")}
          </Button>
        </>
      }
    >
      <p className="mb-4 text-sm text-muted">{t("resetHelp")}</p>
      <Label htmlFor="rp-pass" required>
        {t("newPassword")}
      </Label>
      <PasswordInput id="rp-pass" data-autofocus autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} aria-invalid={!!fe.errors.newPassword || undefined} />
      <FieldHint>{t("passwordHint")}</FieldHint>
      <FieldError>{fe.errors.newPassword ?? fe.formError}</FieldError>
    </Dialog>
  );
}

function UsersTab() {
  const t = useTranslations("users");
  const locale = useLocale() as Locale;
  const me = useMe();
  const digits = digitsFor(me.data, locale);
  const toast = useToast();
  const message = useRuntimeMessage();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => {
    const h = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(h);
  }, [text]);
  const list = useUsers({ q, page, pageSize: 25 });
  const remove = useDeleteUser();
  const [editing, setEditing] = useState<UserRow | "new" | null>(null);
  const [resetting, setResetting] = useState<UserRow | null>(null);
  const [deleting, setDeleting] = useState<UserRow | null>(null);
  const meta = list.data?.meta as PageMeta | undefined;

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="w-72 max-w-full">
          <Label htmlFor="u-q" className="sr-only">
            {t("search")}
          </Label>
          <Input id="u-q" type="search" placeholder={t("search")} value={text} onChange={(e) => { setText(e.target.value); setPage(1); }} />
        </div>
        <Button variant="primary" icon={<FaUserPlus aria-hidden="true" />} onClick={() => setEditing("new")}>
          {t("newUser")}
        </Button>
      </div>
      {list.isPending ? (
        <LoadingBlock rows={5} />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : !list.data.data.length ? (
        <EmptyState title={t("noUsers")} />
      ) : (
        <ul className="divide-y divide-border">
          {list.data.data.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <div className="min-w-0">
                <p className="font-medium">
                  {u.fullName}
                  {u.id === me.data?.id ? <span className="ms-2 text-xs text-muted">({t("you")})</span> : null}
                </p>
                <p className="text-xs text-muted" dir="ltr">
                  {u.email}
                </p>
                <p className="mt-1 flex flex-wrap gap-1">
                  {u.roles.map((r) => (
                    <Badge key={r.id} tone="info">
                      {r.name}
                    </Badge>
                  ))}
                  {u.extraPermissions.length ? <Badge>{t("plusPermissions", { count: u.extraPermissions.length })}</Badge> : null}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted">{u.lastLoginAt ? `${t("lastLogin")} ${dateTimeLabel(u.lastLoginAt, locale, digits)}` : t("neverLoggedIn")}</span>
                {!u.isActive ? <Badge tone="danger">{t("disabled")}</Badge> : u.isLocked ? <Badge tone="warning">{t("locked")}</Badge> : null}
                <IconButton label={`${t("editUser")}: ${u.fullName}`} onClick={() => setEditing(u)}>
                  <FaPen aria-hidden="true" />
                </IconButton>
                <IconButton label={`${t("resetPassword")}: ${u.fullName}`} onClick={() => setResetting(u)}>
                  <FaKey aria-hidden="true" />
                </IconButton>
                {u.id !== me.data?.id ? (
                  <IconButton label={`${t("deleteUser")}: ${u.fullName}`} onClick={() => setDeleting(u)}>
                    <FaTrashCan aria-hidden="true" />
                  </IconButton>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      {meta && meta.totalPages > 1 ? (
        <nav aria-label={t("pages")} className="mt-4 flex justify-between">
          <Button size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            {t("previous")}
          </Button>
          <Button size="sm" disabled={page >= meta.totalPages} onClick={() => setPage(page + 1)}>
            {t("next")}
          </Button>
        </nav>
      ) : null}
      {editing ? <UserDialog user={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} /> : null}
      {resetting ? <ResetDialog user={resetting} onClose={() => setResetting(null)} /> : null}
      <Dialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={t("deleteUser")}
        description={deleting ? `${deleting.fullName} · ${deleting.email}` : ""}
        footer={
          <>
            <Button onClick={() => setDeleting(null)}>{t("cancel")}</Button>
            <Button
              variant="danger"
              loading={remove.isPending}
              onClick={() =>
                deleting &&
                remove.mutate(deleting.id, {
                  onSuccess: () => {
                    toast("success", t("deleted"));
                    setDeleting(null);
                  },
                  onError: (e) => toast("error", message(e)),
                })
              }
            >
              {t("deleteUser")}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">{t("deleteHelp")}</p>
      </Dialog>
    </Card>
  );
}

function RoleDialog({ role, onClose }: { role?: RoleRow; onClose: () => void }) {
  const t = useTranslations("users");
  const toast = useToast();
  const save = useSaveRole();
  const fe = useFieldErrors();
  const [v, setV] = useState({ key: role?.key ?? "", name: role?.name ?? "", description: role?.description ?? "", permissions: role?.permissions ?? [] });
  const set = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));
  return (
    <Dialog
      open
      onClose={onClose}
      size="xl"
      title={role ? t("editRole") : t("newRole")}
      description={role?.isSystem ? t("systemRoleHelp") : undefined}
      footer={
        <>
          <Button onClick={onClose}>{t("cancel")}</Button>
          <Button
            variant="primary"
            loading={save.isPending}
            onClick={async () => {
              fe.clear();
              try {
                await save.mutateAsync(role ? { id: role.id, body: { name: v.name, description: v.description, permissions: v.permissions } } : { body: v });
                toast("success", t("saved"));
                onClose();
              } catch (err) {
                fe.take(err);
              }
            }}
          >
            {t("save")}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          {role ? null : (
            <div>
              <Label htmlFor="r-key" required>
                {t("roleKey")}
              </Label>
              <Input id="r-key" dir="ltr" value={v.key} onChange={(e) => set({ key: e.target.value.toLowerCase() })} aria-invalid={!!fe.errors.key || undefined} />
              <FieldHint>{t("roleKeyHint")}</FieldHint>
              <FieldError>{fe.errors.key}</FieldError>
            </div>
          )}
          <div>
            <Label htmlFor="r-name" required>
              {t("roleName")}
            </Label>
            <Input id="r-name" data-autofocus value={v.name} onChange={(e) => set({ name: e.target.value })} aria-invalid={!!fe.errors.name || undefined} />
            <FieldError>{fe.errors.name}</FieldError>
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="r-desc">{t("roleDescription")}</Label>
            <Textarea id="r-desc" rows={2} maxLength={300} value={v.description} onChange={(e) => set({ description: e.target.value })} />
          </div>
        </div>
        <PermissionPicker idPrefix="r-perm" value={v.permissions} onChange={(x) => set({ permissions: x })} />
        <FieldError>{fe.formError}</FieldError>
      </div>
    </Dialog>
  );
}

function RolesTab() {
  const t = useTranslations("users");
  const toast = useToast();
  const message = useRuntimeMessage();
  const roles = useRoles();
  const remove = useDeleteRole();
  const [editing, setEditing] = useState<RoleRow | "new" | null>(null);
  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <p className="max-w-xl text-sm text-muted">{t("rolesHelp")}</p>
        <Button variant="primary" icon={<FaPlus aria-hidden="true" />} onClick={() => setEditing("new")}>
          {t("newRole")}
        </Button>
      </div>
      {roles.isPending ? (
        <LoadingBlock rows={4} />
      ) : roles.isError ? (
        <ErrorState error={roles.error} onRetry={() => roles.refetch()} />
      ) : (
        <ul className="divide-y divide-border">
          {roles.data.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <div className="min-w-0">
                <p className="font-medium">
                  {r.name} {r.isSystem ? <Badge>{t("system")}</Badge> : null}
                </p>
                <p className="text-xs text-muted">
                  {t("permissionCount", { count: r.permissions.length })} · {t("userCount", { count: r.userCount })}
                </p>
              </div>
              <div className="flex gap-1">
                <IconButton label={`${t("editRole")}: ${r.name}`} onClick={() => setEditing(r)}>
                  <FaPen aria-hidden="true" />
                </IconButton>
                {!r.isSystem && r.userCount === 0 ? (
                  <IconButton
                    label={`${t("deleteRole")}: ${r.name}`}
                    onClick={() => remove.mutate(r.id, { onSuccess: () => toast("success", t("deleted")), onError: (e) => toast("error", message(e)) })}
                  >
                    <FaTrashCan aria-hidden="true" />
                  </IconButton>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing ? <RoleDialog role={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} /> : null}
    </Card>
  );
}

export default function UsersPage() {
  const t = useTranslations("users");
  const perms = useMe().data?.permissions ?? [];
  const canUsers = perms.includes(PERMISSIONS.USERS_MANAGE);
  const canRoles = perms.includes(PERMISSIONS.ROLES_MANAGE);
  const [tab, setTab] = useState<"users" | "roles">(canUsers ? "users" : "roles");
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={t("title")} description={t("intro")} />
      <div className="mb-5">
        <Tabs
          label={t("title")}
          value={tab}
          onChange={setTab}
          tabs={[...(canUsers ? [{ key: "users" as const, label: t("tabs.users") }] : []), ...(canRoles ? [{ key: "roles" as const, label: t("tabs.roles") }] : [])]}
        />
      </div>
      {tab === "users" && canUsers ? <UsersTab /> : null}
      {tab === "roles" && canRoles ? <RolesTab /> : null}
    </div>
  );
}
