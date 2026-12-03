/** A name `table` and `store.database` write into SQL unquoted: a letter or `_`, then letters, digits and `_`. */
export const SQL_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/
