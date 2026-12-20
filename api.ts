export async function api(path: string, body?: any) {
  const file = body instanceof FormData;
  const r = await fetch("/api/" + path, {
    signal: ["login", "join", "me"].includes(path)
      ? AbortSignal.timeout(10000)
      : undefined,
    ...(body
      ? {
          method: "POST",
          headers: file ? {} : { "content-type": "application/json" },
          body: file ? body : JSON.stringify(body),
        }
      : {}),
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error || "Try again later");
  return result;
}
export async function inviteLink(key: string) {
  const hosting = await api("hosting").catch(() => {
    throw Error("Could not check the player link. Please try again.");
  });
  if (hosting.home && !hosting.origin) {
    throw Error(
      "The player tunnel is offline or still connecting. Check the Waystone window and try again.",
    );
  }
  return (hosting.origin || location.origin) + "/join/" + key;
}
