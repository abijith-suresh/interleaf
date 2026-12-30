import { createSignal } from "solid-js";
import EditorButton from "./ui/EditorButton";
import EditorIcon from "./ui/EditorIcon";

interface Props {
  busy: boolean;
  statusMessage: string;
  onFilesSelected: (files: File[]) => void;
  onPickerChange?: (open: boolean) => void;
}

export default function EditorUploader(props: Props) {
  const [isDragOver, setIsDragOver] = createSignal(false);
  let fileInput!: HTMLInputElement;

  function pickFile() {
    if (props.busy) return;
    props.onPickerChange?.(true);
    fileInput.click();
  }

  function handleFiles(files: File[]) {
    if (files.length === 0 || props.busy) return;
    props.onFilesSelected(files);
  }

  function preventBusyDrop(event: DragEvent) {
    if (!props.busy) return;
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <section
      class="editor-uploader"
      aria-label="Add files"
      onDragOver={preventBusyDrop}
      onDrop={preventBusyDrop}
    >
      <div class="editor-uploader-inner">
        <div class="editor-uploader-intro">
          <h2>Add PDFs and images.</h2>
        </div>
        <EditorButton
          data-testid="editor-upload-dropzone"
          disabled={props.busy}
          aria-busy={props.busy}
          aria-describedby="editor-upload-status"
          aria-label="Add files or drop them here"
          class={`editor-dropzone ${props.busy ? "is-busy" : ""} ${isDragOver() ? "is-drag-over" : ""}`}
          onClick={pickFile}
          onKeyDown={(e) => {
            if (props.busy) return;
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              pickFile();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (props.busy) return;
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            if (props.busy) return;
            handleFiles(Array.from(e.dataTransfer?.files ?? []));
          }}
        >
          <span class="editor-dropzone-icon" aria-hidden="true">
            <EditorIcon name="upload" />
          </span>
          <span class="editor-dropzone-copy">
            <strong>{props.busy ? "Preparing PDF…" : "Add files"}</strong>
            <span>{props.busy ? props.statusMessage : "or drop them here"}</span>
          </span>
        </EditorButton>
        <input
          ref={fileInput}
          data-testid="editor-upload-input"
          type="file"
          accept="application/pdf,image/png,image/jpeg,.pdf,.png,.jpg,.jpeg"
          multiple
          name="pdf"
          aria-label="Add files"
          class="hidden"
          disabled={props.busy}
          onCancel={() => props.onPickerChange?.(false)}
          onChange={(e) => {
            props.onPickerChange?.(false);
            handleFiles(Array.from(e.currentTarget.files ?? []));
            e.currentTarget.value = "";
          }}
        />
        <p
          id="editor-upload-status"
          class="editor-upload-status"
          data-testid="editor-upload-status"
          role="status"
          aria-live="polite"
        >
          {props.busy ? "" : "PDF, PNG or JPEG · "}
          {props.statusMessage}
        </p>
      </div>
    </section>
  );
}
