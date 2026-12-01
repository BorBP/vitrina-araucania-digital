/** Error con código HTTP. Lo lanzan la API y los adaptadores de la Tienda. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const fail = (status: number, message: string): never => {
  throw new AppError(status, message);
};
