"use client";

import { useActionState, useState } from "react";
import type { FormState } from "@/app/app/actions";
import { RULEBOOKS } from "@/domain/rules/registry";

type Action = (prev: FormState, form: FormData) => Promise<FormState>;

export function FormMessage({ state }: { state: FormState }) {
  if (state.error) {
    return <p role="alert" className="rounded-[3px] border border-stop/40 bg-stop-soft px-3 py-2 text-sm font-medium text-stop">{state.error}</p>;
  }
  if (state.notice) {
    return <p role="status" className="rounded-[3px] border border-line bg-wash px-3 py-2 text-sm">{state.notice}</p>;
  }
  return null;
}

export function LoginForm({ action, next }: { action: Action; next: string }) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <form action={submit} className="mt-6 space-y-4">
      <input type="hidden" name="next" value={next} />
      <div>
        <label htmlFor="login-email" className="label">Email address</label>
        <input id="login-email" name="email" type="email" required autoComplete="email" className="field" maxLength={254} />
      </div>
      <FormMessage state={state} />
      <button type="submit" className="btn-primary w-full sm:w-auto" disabled={pending}>
        {pending ? "Sending…" : "Email me a sign-in link"}
      </button>
    </form>
  );
}

const UNIONS = RULEBOOKS.flatMap((r) =>
  r.bodies.map((b) => ({ value: `${r.id}:${b.id}`, universityId: r.id, bodyId: b.id, label: r.bodies.length > 1 ? `${r.name}: ${b.name}` : r.name })),
);

export function CreateSocietyForm({ action }: { action: Action }) {
  const [state, submit, pending] = useActionState(action, {});
  const [union, setUnion] = useState(UNIONS[0]);
  return (
    <form action={submit} className="space-y-4">
      <div>
        <label htmlFor="society-name" className="label">Society name</label>
        <input id="society-name" name="name" required minLength={2} maxLength={80} className="field" autoComplete="organization" />
      </div>
      <div>
        <label htmlFor="society-union" className="label">Union it is registered with</label>
        <select
          id="society-union"
          className="field"
          value={union.value}
          onChange={(e) => setUnion(UNIONS.find((u) => u.value === e.target.value) ?? UNIONS[0])}
          aria-describedby="society-union-hint"
        >
          {UNIONS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
        </select>
        <p id="society-union-hint" className="mt-1 text-sm text-mute">This sets the rules every event is checked against and cannot be changed later.</p>
        <input type="hidden" name="universityId" value={union.universityId} />
        <input type="hidden" name="bodyId" value={union.bodyId} />
      </div>
      <FormMessage state={state} />
      <button type="submit" className="btn-primary" disabled={pending}>{pending ? "Creating…" : "Create society"}</button>
    </form>
  );
}

const ROLE_LABEL = { owner: "Owner", committee: "Committee", viewer: "Viewer" } as const;
export type Role = keyof typeof ROLE_LABEL;

function RoleSelect({ id, defaultValue }: { id: string; defaultValue: Role }) {
  return (
    <select id={id} name="role" className="field-sm" defaultValue={defaultValue}>
      {Object.entries(ROLE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select>
  );
}

export function InviteForm({ action }: { action: Action }) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <form action={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
        <div>
          <label htmlFor="invite-email" className="label">Email address</label>
          <input id="invite-email" name="email" type="email" required maxLength={254} className="field" autoComplete="off" />
        </div>
        <div>
          <label htmlFor="invite-role" className="label">Role</label>
          <select id="invite-role" name="role" className="field" defaultValue="committee">
            {Object.entries(ROLE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      </div>
      <FormMessage state={state} />
      <button type="submit" className="btn-primary" disabled={pending}>{pending ? "Sending…" : "Send invite"}</button>
    </form>
  );
}

export function MemberRow({
  email,
  role,
  isSelf,
  canManage,
  setRole,
  remove,
}: {
  email: string;
  role: Role;
  isSelf: boolean;
  canManage: boolean;
  setRole: Action;
  remove: (prev: FormState) => Promise<FormState>;
}) {
  const [roleState, submitRole, savingRole] = useActionState(setRole, {});
  const [removeState, submitRemove, removing] = useActionState(remove, {});
  const id = `role-${email.replace(/[^a-z0-9]/gi, "-")}`;
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 break-all font-medium">
          {email || "Unknown member"} {isSelf ? <span className="font-normal text-mute">(you)</span> : null}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {canManage ? (
            <form action={submitRole} className="flex items-center gap-2">
              <label htmlFor={id} className="sr-only">Role for {email}</label>
              <RoleSelect id={id} defaultValue={role} />
              <button type="submit" className="btn-quiet whitespace-nowrap" disabled={savingRole}>Save role</button>
            </form>
          ) : (
            <span className="text-sm text-mute">{ROLE_LABEL[role]}</span>
          )}
          {canManage || isSelf ? (
            <form action={submitRemove}>
              <button type="submit" className="btn-quiet" disabled={removing}>{isSelf ? "Leave" : "Remove"}</button>
            </form>
          ) : null}
        </div>
      </div>
      <div className="mt-2 empty:hidden"><FormMessage state={roleState.error || roleState.notice ? roleState : removeState} /></div>
    </li>
  );
}

export function AcceptInviteForm({ action }: { action: (prev: FormState) => Promise<FormState> }) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <form action={submit} className="mt-6 space-y-4">
      <FormMessage state={state} />
      <button type="submit" className="btn-primary" disabled={pending}>{pending ? "Joining…" : "Accept invite"}</button>
    </form>
  );
}
