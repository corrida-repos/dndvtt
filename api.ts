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
export async function invite(key: string) {
  let hosting;
  try {
    hosting = await api("hosting");
  } catch {
    alert("Could not check the player link. Please try again.");
    return;
  }
  if (hosting.home && !hosting.origin) {
    alert(
      "The player tunnel is offline or still connecting. Check the Waystone window and try again.",
    );
    return;
  }
  const url = (hosting.origin || location.origin) + "/join/" + key;
  try {
    await navigator.clipboard.writeText(url);
    alert("Invite link copied");
  } catch {
    prompt("Copy invite link", url);
  }
}
