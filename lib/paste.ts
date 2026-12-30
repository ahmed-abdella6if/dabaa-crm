/** صورة في اللي اتلصق. لو معاها نص (نسخ من إكسل أو وورد) والواحد بيكتب في خانة، يبقى قصده النص */
export function pastedImage(d: { types: readonly string[]; files: ArrayLike<File> } | null, typing: boolean): File | null {
  if (!d || (typing && d.types.includes('text/plain'))) return null;
  return Array.from(d.files).find((f) => f.type.startsWith('image/')) ?? null;
}
export type SlotInfo = { name: string; target: string; auto: boolean };
/** الصورة تروح فين: اللي الماوس عليها، أو الخانة الوحيدة في فورم، أو نسأل. الخانة اللي بترفع على طول (auto) منرفعش عليها من غير سؤال */
export function pickSlot<T extends SlotInfo>(slots: T[], pointed: T | undefined): { go: T } | { ask: T[] } | 'hint' | null {
  if (pointed) return { go: pointed };
  if (!slots.length) return null;
  if (slots.length === 1 && !slots[0].auto) return { go: slots[0] };
  return slots.length <= 6 && slots.every((s) => s.target === slots[0].target) ? { ask: slots } : 'hint';
}
