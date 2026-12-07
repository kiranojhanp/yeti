import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { PackedNamespace } from "./pack";

interface RelationsExports extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  __new(size: number, id: number): number;
  __pin(ptr: number): number;
  __unpin(ptr: number): void;
  compute(
    entityCount: number,
    entityNameIds: number,
    typeIdCount: number,
    entityByType: number,
    fieldCount: number,
    fieldOwner: number,
    fieldTypeId: number,
    fieldFlags: number,
    entityFieldStart: number,
    targetEntity: number,
    outKind: number
  ): void;
}

interface Layout {
  entityNameIds: number;
  entityByType: number;
  fieldOwner: number;
  fieldTypeId: number;
  fieldFlags: number;
  entityFieldStart: number;
  targetEntity: number;
  outKind: number;
  bytes: number;
}

function align4(value: number): number {
  return (value + 3) & ~3;
}

/**
 * Minimal host around the AssemblyScript relation kernel. One arena is
 * allocated up front and reused; `upload()` is deliberately separate from
 * `run()` so benchmarks can measure kernel time without copy noise.
 */
export class WasmRelations {
  readonly exports: RelationsExports;
  private layout: Layout | null = null;
  private arena: number = 0;
  private outView: Uint8Array | null = null;
  private packed: PackedNamespace | null = null;

  constructor(
    wasmPath = typeof process !== "undefined" && process.env.YETI_RELATIONS_WASM
      ? process.env.YETI_RELATIONS_WASM
      : fileURLToPath(new URL("../relations.wasm", import.meta.url))
  ) {
    const module = new WebAssembly.Module(readFileSync(wasmPath));
    const instance = new WebAssembly.Instance(module, {
      env: {
        abort(message: number, file: number, line: number, column: number) {
          throw new Error(
            `AssemblyScript abort at ${line}:${column} (${message}/${file})`
          );
        },
      },
    });
    this.exports = instance.exports as RelationsExports;
  }

  /** Allocate (or reuse) the arena for this namespace shape and copy inputs. */
  upload(packed: PackedNamespace): void {
    this.packed = packed;
    const { entityCount, fieldCount, typeIdCount } = packed;
    const size =
      align4(entityCount * 4) +
      align4(fieldCount * 4) +
      align4(fieldCount * 4) +
      align4(fieldCount * 4) +
      align4(typeIdCount * 4) +
      align4(fieldCount * 4) +
      align4((entityCount + 1) * 4) +
      align4(fieldCount);

    if (!this.layout || this.layout.bytes !== size) {
      if (this.arena !== 0) this.exports.__unpin(this.arena);
      this.arena = this.exports.__pin(this.exports.__new(size, 0));
      const base = this.arena;
      let offset = base;
      const take = (bytes: number): number => {
        const at = offset;
        offset += align4(bytes);
        return at;
      };
      this.layout = {
        entityNameIds: take(entityCount * 4),
        fieldOwner: take(fieldCount * 4),
        fieldTypeId: take(fieldCount * 4),
        fieldFlags: take(fieldCount * 4),
        entityByType: take(typeIdCount * 4),
        targetEntity: take(fieldCount * 4),
        entityFieldStart: take((entityCount + 1) * 4),
        outKind: take(fieldCount),
        bytes: size,
      };
    }

    const layout = this.layout;
    this.copyIn(layout.entityNameIds, packed.entityNameIds);
    this.copyIn(layout.fieldOwner, packed.fieldOwner);
    this.copyIn(layout.fieldTypeId, packed.fieldTypeId);
    this.copyIn(layout.fieldFlags, packed.fieldFlags);
    this.outView = new Uint8Array(
      this.exports.memory.buffer,
      layout.outKind,
      fieldCount
    );
  }

  /** Run the kernel against the currently uploaded inputs. */
  run(): void {
    const layout = this.layout;
    const packed = this.packed;
    if (!layout || !packed) {
      throw new Error("upload() must be called before run()");
    }
    this.exports.compute(
      packed.entityCount,
      layout.entityNameIds,
      packed.typeIdCount,
      layout.entityByType,
      packed.fieldCount,
      layout.fieldOwner,
      layout.fieldTypeId,
      layout.fieldFlags,
      layout.entityFieldStart,
      layout.targetEntity,
      layout.outKind
    );
  }

  /** Relation kind per field (0 none, 1 relation, 2 many-to-many). */
  result(): Uint8Array {
    if (!this.outView) throw new Error("run() must be called before result()");
    return this.outView;
  }

  /** Upload + run + copy the result out, i.e. the full boundary cost. */
  compute(packed: PackedNamespace): Uint8Array {
    this.upload(packed);
    this.run();
    return this.result().slice();
  }

  private copyIn(ptr: number, source: Int32Array): void {
    const target = new Uint8Array(
      this.exports.memory.buffer,
      ptr,
      source.byteLength
    );
    target.set(
      new Uint8Array(source.buffer, source.byteOffset, source.byteLength)
    );
  }
}
