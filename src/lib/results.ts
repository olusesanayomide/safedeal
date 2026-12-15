export type Result<TValue, TError> =
  | { isSuccess: true; value: TValue }
  | { isSuccess: false; error: TError };

export function createSuccess<TValue>(value: TValue): Result<TValue, never> {
  return { isSuccess: true, value };
}

export function createFailure<TError>(error: TError): Result<never, TError> {
  return { isSuccess: false, error };
}