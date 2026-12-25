// studio.title/v1 [{"op":"unicode","form":"NFKC"},{"op":"lowercase"},{"op":"words","keep":""},{"op":"trim"}]
export function titleKey(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}
