"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { vi } from "@/lib/i18n/vi";
import { Notice, request, useAction } from "../client";
import { dateLabel, Empty } from "../common";
import { MaterialUpload } from "../groups";
import type { GroupMaterialItem } from "./types";

const t = vi.classTabs;

export function MaterialsPanel({ groupId, materials }: { groupId: string; materials: GroupMaterialItem[] }) {
  const op = useAction();
  const [removingId, setRemovingId] = useState<string | null>(null);

  return (
    <div className="learn-two">
      <section className="learn-box">
        <h2>
          {vi.teacherGroups.materials} ({materials.length})
        </h2>
        <Notice notice={op.notice} />
        {!materials.length ? (
          <Empty title={vi.teacherGroups.noMaterials}>{t.materialsEmpty}</Empty>
        ) : (
          materials.map((material) => (
            <article className="learn-item" key={material.id}>
              <div className="learn-row">
                <div>
                  {material.signedUrl ? (
                    <a className="learn-link" href={material.signedUrl} target="_blank" rel="noreferrer">
                      {material.title}
                    </a>
                  ) : (
                    <strong>{material.title}</strong>
                  )}
                  <p className="learn-subtle">
                    {material.file_type.toUpperCase()} · {t.chunkCount(material.chunkCount)} ·{" "}
                    {dateLabel(material.created_at)}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={op.pending}
                  onClick={() => {
                    setRemovingId(material.id);
                    void op.run(async () => {
                      try {
                        await request("materials/upload", { group_id: groupId, material_id: material.id }, "DELETE");
                      } finally {
                        setRemovingId(null);
                      }
                    }, t.materialRemoved);
                  }}
                >
                  <Trash2 size={15} />
                  {op.pending && removingId === material.id ? vi.common.processing : t.remove}
                </Button>
              </div>
            </article>
          ))
        )}
      </section>
      <section className="learn-box">
        <h2>{vi.groups.uploadMaterials}</h2>
        <MaterialUpload groupId={groupId} />
      </section>
    </div>
  );
}
