import { beforeEach, describe, expect, it, vi } from "vitest";

const sonnerToast = vi.fn() as unknown as {
  (message: string): void;
  dismiss: ReturnType<typeof vi.fn>;
};
sonnerToast.dismiss = vi.fn();

vi.mock("sonner", () => ({
  toast: sonnerToast,
}));

const { useToast } = await import("../use-toast");
const { toast: directToast } = await import("../use-toast");
const sonner = (await import("sonner")) as unknown as { toast: typeof sonnerToast };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useToast", () => {
  it("exposes Sonner's toast engine unchanged", () => {
    const { toast } = useToast();

    expect(toast).toBe(sonner.toast);
    expect(directToast).toBe(sonner.toast);
  });

  it("forwards a toast call to Sonner", () => {
    const { toast } = useToast();

    toast("Saved");

    expect(sonnerToast).toHaveBeenCalledTimes(1);
    expect(sonnerToast).toHaveBeenCalledWith("Saved");
  });

  it("forwards dismiss with an explicit id", () => {
    const { dismiss } = useToast();

    dismiss("toast-42");

    expect(sonnerToast.dismiss).toHaveBeenCalledWith("toast-42");
  });

  it("forwards dismiss without an id so Sonner clears all toasts", () => {
    useToast().dismiss();

    expect(sonnerToast.dismiss).toHaveBeenCalledTimes(1);
    expect(sonnerToast.dismiss).toHaveBeenCalledWith(undefined);
  });
});
