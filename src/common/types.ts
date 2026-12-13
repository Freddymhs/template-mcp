// Tipos del SDK: un ToolResult propio (sin index signature) no era asignable al
// retorno que espera registerTool, y los helpers de errors.ts no se podían usar.
export type {
  CallToolResult as ToolResult,
  TextContent,
} from '@modelcontextprotocol/sdk/types.js';
