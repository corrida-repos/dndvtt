export async function api(path: string, body?: any) {
  const file = body instanceof FormData;
  const r = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: file ? {} : { "content-type": "application/json" },
          body: file ? body : JSON.stringify(body),
        }
      : {},
  );
  const result = await r.json();
  if (!r.ok) throw Error(result.error || "Try again later");
  return result;
}
export async function invite(key: string) {
  const url = location.origin + "/join/" + key;
  try {
    await navigator.clipboard.writeText(url);
    alert("Invite link copied");
  } catch {
    prompt("Copy invite link", url);
  }
}
