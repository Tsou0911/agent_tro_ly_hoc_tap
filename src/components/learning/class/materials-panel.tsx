"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { vi } from "@/lib/i18n/vi";
import { Notice, request, useAction } from "../client";
import { dateLabel, Empty } from "../common";
import { MaterialUpload } from "../groups";
import type { AddProposals } from "../tests/test-builder";
import { UploadProposals } from "../tests/test-draft";
import { PracticeSetEditor } from "./practice-set-editor";
import type { GroupMaterialItem } from "./types";

const t = vi.classTabs;

export function MaterialsPanel({ groupId, materials, onPick }: { groupId: string; materials: GroupMaterialItem[]; onPick: AddProposals }) {
  const op = useAction();
  const [uploadedId, setUploadedId] = useState<string | null>(null);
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
                  <p className="learn-subtle">{releaseLabel(material, materials)}</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={op.pending}
                  onClick={() => {
                    if (!window.confirm(t.confirmRemoveMaterial)) return;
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
              <ReleaseForm groupId={groupId} material={material} materials={materials} />
              {material.chunkCount > 0 && (
                <PracticeSetEditor groupId={groupId} materialId={material.id} summary={material.practiceSets} />
              )}
            </article>
          ))
        )}
      </section>
      <div className="learn-list">
        <section className="learn-box">
          <h2>{vi.groups.uploadMaterials}</h2>
          <MaterialUpload groupId={groupId} onUploaded={setUploadedId} />
        </section>
        {uploadedId && <UploadProposals key={uploadedId} groupId={groupId} materialId={uploadedId} onPick={(questions) => {
          setUploadedId(null);
          onPick(questions);
        }} />}
      </div>
    </div>
  );
}

const r = t.release;

function releaseLabel(material: GroupMaterialItem, materials: GroupMaterialItem[]) {
  const parts = [material.release_at && new Date(material.release_at) > new Date() ? r.opensAt(dateLabel(material.release_at, true)) : r.openNow];
  const before = materials.find((m) => m.id === material.prerequisite_id);
  if (before) parts.push(r.after(before.title));
  return parts.join(" · ");
}

/** datetime-local wants local "YYYY-MM-DDTHH:mm"; the server stores an ISO instant (M6-06). */
function localInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function ReleaseForm({ groupId, material, materials }: { groupId: string; material: GroupMaterialItem; materials: GroupMaterialItem[] }) {
  const op = useAction();
  return (
    <details className="learn-details">
      <summary>{r.heading}</summary>
      <form className="learn-form" onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const at = String(data.get("release_at") ?? "");
        const before = String(data.get("prerequisite_id") ?? "");
        void op.run(() => request("materials", {
          group_id: groupId, material_id: material.id,
          release_at: at ? new Date(at).toISOString() : null, prerequisite_id: before || null,
        }, "PATCH"), r.saved);
      }}>
        <label>{r.releaseAt}<input name="release_at" type="datetime-local" max="9999-12-31T23:59" defaultValue={localInput(material.release_at)} /></label>
        <label>{r.prerequisite}
          <select name="prerequisite_id" defaultValue={material.prerequisite_id ?? ""}>
            <option value="">{r.none}</option>
            {materials.filter((m) => m.id !== material.id).map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
          </select>
        </label>
        <div><Button type="submit" size="sm" disabled={op.pending}>{op.pending ? vi.common.processing : r.save}</Button></div>
        <Notice notice={op.notice} />
      </form>
    </details>
  );
}
