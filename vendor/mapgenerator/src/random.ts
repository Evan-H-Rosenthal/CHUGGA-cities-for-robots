// Per-run seeded random source for the headless MapGenerator module.
let state = 0;
export const randomState = (): number => state;
export function restoreRandomState(value: number): void { state = value; }

export function seedRandom(seed: string): void {
    state = 2166136261;
    for (const character of seed) {
        state = Math.imul(state ^ character.codePointAt(0), 16777619);
    }
}

export function random(): number {
    state = (state + 0x6d2b79f5) | 0;
    let bits = Math.imul(state ^ (state >>> 15), state | 1);
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), bits | 61);
    return ((bits ^ (bits >>> 14)) >>> 0) / 4294967296;
}
