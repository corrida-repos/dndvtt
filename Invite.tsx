import React, { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link2 } from "lucide-react";
import { inviteLink } from "./api";

export function InviteButton({
  invite,
  compact = false,
}: {
  invite: string;
  compact?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef(0);

  async function copy(value: string, version: number) {
    try {
      await navigator.clipboard.writeText(value);
      if (request.current === version) setStatus("Invite link copied.");
    } catch {
      if (request.current !== version) return;
      setStatus("Select and copy the invite link manually.");
      input.current?.select();
    }
  }

  async function open() {
    const version = ++request.current;
    setUrl("");
    setStatus("Checking the player link…");
    setBusy(true);
    dialog.current?.showModal();
    try {
      const link = await inviteLink(invite);
      if (request.current !== version) return;
      setUrl(link);
      await copy(link, version);
    } catch (error) {
      if (request.current === version) setStatus((error as Error).message);
    } finally {
      if (request.current === version) setBusy(false);
    }
  }

  function close() {
    ++request.current;
    setUrl("");
    setStatus("");
    setBusy(false);
  }

  return (
    <>
      <button
        className={compact ? undefined : "primary"}
        title={compact ? "Copy invite" : undefined}
        aria-label={compact ? "Copy invite" : undefined}
        onClick={open}
      >
        <Link2 />
        {!compact && "Invite"}
      </button>
      {createPortal(
        <dialog
          className="inviteDialog"
          ref={dialog}
          aria-label="Invite players"
          onClose={close}
        >
          <div className="inviteContent">
            <h2>Invite players</h2>
            <p role="status">{status}</p>
            {url && (
              <label>
                Invite link
                <input
                  ref={input}
                  value={url}
                  readOnly
                  onFocus={(event) => event.currentTarget.select()}
                />
              </label>
            )}
            <div className="row">
              {url && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => copy(url, request.current)}
                >
                  Copy link
                </button>
              )}
              <button onClick={() => dialog.current?.close()}>Close</button>
            </div>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}
