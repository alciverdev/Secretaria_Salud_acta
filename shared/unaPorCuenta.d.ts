export function unaPorCuenta<T>(): (de: string, tarea: () => Promise<T>) => Promise<T>
