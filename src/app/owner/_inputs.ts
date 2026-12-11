export function uuid(value: FormDataEntryValue | string | null | undefined) {
  return typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value) ? value : null;
}

export function formText(form: FormData, name: string, maxLength: number) {
  const entry = form.get(name);
  if (entry === null) return "";
  if (typeof entry !== "string") return null;
  const value = entry.trim();
  return value.length <= maxLength ? value : null;
}
