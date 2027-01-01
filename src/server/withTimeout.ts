/** Stops waiting for an outside service after `ms`, so it can't hold up an order. The work itself may still finish. */
export const withTimeout = <T>(work: PromiseLike<T>, ms = 8000): Promise<T> => {
  let timer: NodeJS.Timeout;
  return Promise.race([
    work,
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`No answer after ${ms / 1000} s`)), ms); })
  ]).finally(() => clearTimeout(timer));
};
