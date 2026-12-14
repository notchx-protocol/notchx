'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { useSession } from './session.tsx';

/** The profile's nickname form, shown only to the wallet that owns the profile once signed in. */
export function NicknameEditor({
  wallet,
  nickname,
}: {
  readonly wallet: string;
  readonly nickname: string | null;
}) {
  const router = useRouter();
  const session = useSession();
  const [value, setValue] = useState(nickname ?? '');
  const [problem, setProblem] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);

  if (session.account?.address !== wallet) {
    return null;
  }
  const current = session.account.nickname ?? nickname;
  return (
    <form
      className="space-y-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        setIsSaving(true);
        void session.setNickname(value.trim()).then((refused) => {
          setProblem(refused);
          setIsSaving(false);
          if (refused === undefined) router.refresh();
        });
      }}
    >
      <label htmlFor="nickname" className="block text-[11px] text-white/50">
        {current === null ? 'Pick a nickname' : 'Change your nickname'}
      </label>
      <div className="flex gap-2">
        <div className="flex min-w-0 flex-1 items-center rounded-lg bg-white/[0.04] px-3 ring-1 ring-white/[0.08] focus-within:ring-accent">
          <span aria-hidden="true" className="text-white/40">
            @
          </span>
          <input
            id="nickname"
            value={value}
            maxLength={20}
            autoComplete="off"
            spellCheck={false}
            pattern="\w{3,20}"
            title="3 to 20 letters, digits or underscores"
            aria-invalid={problem !== undefined}
            aria-describedby="nickname-help"
            onChange={(event) => {
              setValue(event.target.value);
              setProblem(undefined);
            }}
            className="h-9 min-w-0 flex-1 bg-transparent text-[14px] outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={isSaving || value.trim() === (current ?? '')}
          className="h-9 rounded-lg bg-accent px-4 text-[13px] text-canvas transition hover:bg-accent/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-50"
        >
          {isSaving ? 'Saving…' : 'Save'}
        </button>
      </div>
      <p
        id="nickname-help"
        role={problem === undefined ? undefined : 'alert'}
        className={`text-[11px] ${problem === undefined ? 'text-white/40' : 'text-red-300'}`}
      >
        {problem ?? '3 to 20 letters, digits or underscores. Others see it on your profile.'}
      </p>
    </form>
  );
}
