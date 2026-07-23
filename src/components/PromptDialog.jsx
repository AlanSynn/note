import { useEffect, useRef, useState } from "react";
import { Modal, Button, TextField } from "@alansynn/design";
import { useVault } from "../vault.jsx";

// Renders the single active prompt OR confirm modal driven by the vault
// provider (runPrompt/runConfirm return Promises). No native prompt/confirm.
export default function PromptDialog() {
  const v = useVault();
  const { prompt, setPrompt, confirm, setConfirm } = v;
  const [val, setVal] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    if (prompt) {
      setVal(prompt.defaultValue ?? "");
      const id = setTimeout(() => inputRef.current?.focus(), 40);
      return () => clearTimeout(id);
    }
  }, [prompt]);

  if (confirm) {
    const close = (result) => {
      const resolve = confirm.resolve;
      setConfirm(null);
      resolve(result);
    };
    return (
      <Modal open onOpenChange={(o) => !o && close(false)} title={confirm.title} size="sm" hideClose>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            close(true);
          }}
        >
          <p className="text-soft m-0 whitespace-pre-line leading-relaxed">{confirm.body}</p>
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => close(false)}>
              Cancel
            </Button>
            <Button type="submit" variant={confirm.danger ? "danger" : "primary"} autoFocus>
              {confirm.okLabel || "OK"}
            </Button>
          </div>
        </form>
      </Modal>
    );
  }

  if (!prompt) return null;

  const submit = () => {
    const resolve = prompt.resolve;
    setPrompt(null);
    resolve(val);
  };
  const cancel = () => {
    const resolve = prompt.resolve;
    setPrompt(null);
    resolve(null);
  };

  return (
    <Modal open onOpenChange={(o) => !o && cancel()} title={prompt.title} description={prompt.help} size="sm" hideClose>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <TextField ref={inputRef} value={val} onChange={(e) => setVal(e.target.value)} autoComplete="off" />
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={cancel}>
            Cancel
          </Button>
          <Button type="submit" variant="primary">
            {prompt.okLabel || "OK"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
