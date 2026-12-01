/** Error con código HTTP. Lo lanzan la API, la validación y los adaptadores. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function fail(status: number, message: string): never {
  throw new AppError(status, message);
}
