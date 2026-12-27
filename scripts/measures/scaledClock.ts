/**
 * Makes `Date` run faster than real time. Timers keep their real pace. The server and the page get
 * the same start and speed, so they agree on the time.
 *
 * soak.ts also sends this function to the page as source, so it must not use anything outside it.
 * That includes esbuild's `__name` helper, which tsx adds to functions held in a variable.
 */
export function installScaledClock({ start, speed }: { start: number; speed: number }): void {
  const RealDate = Date;
  const clock = { now: () => Math.round(start + (RealDate.now() - start) * speed) };
  globalThis.Date = new Proxy(RealDate, {
    construct: (target, args, newTarget) =>
      Reflect.construct(target, args.length === 0 ? [clock.now()] : args, newTarget),
    apply: () => new RealDate(clock.now()).toString(),
    get: (target, key, receiver) =>
      key === 'now' ? clock.now : Reflect.get(target, key, receiver),
  });
}
