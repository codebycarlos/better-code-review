/// <reference types="vite/client" />
// The stories keep what a node was drawn from on the node itself.
export {};
declare global {
  interface HTMLElement { story?: any }
}
