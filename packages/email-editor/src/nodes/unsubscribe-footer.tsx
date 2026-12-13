import { NodeViewWrapper, NodeViewContent } from "@tiptap/react";

export function UnsubscribeFooterComponent() {
  return (
    <NodeViewWrapper
      className={`react-component footer`}
      draggable="true"
      data-drag-handle=""
    >
      <NodeViewContent className="content" />
    </NodeViewWrapper>
  );
}
