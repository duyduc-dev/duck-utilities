import { useEffect, useRef, useState, lazy, Suspense } from "react";
import { Button } from "@/components/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/Dialog";
import type { BaseModalProps } from "@/containers/ModalRoot/models";
import { useT } from "@/i18n";
import { useCreateArtifact } from "@/queries/artifacts/create";
import { useFindArtifacts } from "@/queries/artifacts/list";
import { useImportAttachments, useImportChats } from "@/queries/chat/import";
import type { Message } from "@/utilities/message";
import { FileList } from "./FileList";
import { FilesStep } from "./FilesStep";
import { ImportReport } from "./ImportReport";
import type { ExportContents, FileResult, ReadFailure, Report, Unused } from "./models";
import { PickStep } from "./PickStep";
import { addFiles, planFiles } from "./plan";
import { createExportReader, runImport, type ExportReader } from "./service";
import { createDocuments, createUploader } from "./uploads";
import { Skeleton } from "@/components/Skeleton";

const ChatPicker = lazy(() =>
  import("./ChatPicker").then((module) => ({ default: module.ChatPicker })),
);

export default function ImportChatsDialog({ onClose }: BaseModalProps) {
  const { t } = useT();
  const { mutateAsync } = useImportChats();
  const { upload, remove } = useImportAttachments();
  const { mutateAsync: createArtifact } = useCreateArtifact();
  const findArtifacts = useFindArtifacts();
  const [reading, setReading] = useState(false);
  const [failure, setFailure] = useState<ReadFailure | null>(null);
  const [contents, setContents] = useState<ExportContents | null>(null);
  const [selected, setSelected] = useState(new Set<string>());
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [stopping, setStopping] = useState(false);
  const [report, setReport] = useState<Report | null>(null);
  const [onFiles, setOnFiles] = useState(false);
  const [added, setAdded] = useState<File[]>([]);
  const [unzipping, setUnzipping] = useState(false);
  const [problems, setProblems] = useState<Message[]>([]);
  const [results, setResults] = useState<FileResult[]>([]);
  const [unused, setUnused] = useState<Unused[]>([]);
  const readerRef = useRef<ExportReader | null>(null);
  const stoppedRef = useRef(false);
  const plan = planFiles(contents?.chats ?? [], selected, added);

  const handleOpenChange = (open: boolean) => {
    // an import is left with Stop, not by a stray click outside
    if (!open && !progress) onClose();
  };

  const handlePick = async (files: File[]) => {
    setReading(true);
    setFailure(null);
    const reader = readerRef.current ?? createExportReader();
    readerRef.current = reader;
    const reply = await reader.read(files);
    setReading(false);
    if ("failure" in reply) {
      setFailure(reply.failure);
      return;
    }
    setContents(reply);
    setSelected(new Set());
  };

  const handleAdd = async (files: File[]) => {
    const zips = files.filter((file) => /\.zip$/i.test(file.name));
    setProblems([]);
    setAdded((known) =>
      addFiles(
        known,
        files.filter((file) => !zips.includes(file)),
      ),
    );
    for (const zip of zips) {
      setUnzipping(true);
      const unzipped = await readerRef.current?.unzip(zip);
      if (!unzipped) {
        const problem = { key: "chat:import.files.badZip", values: { name: zip.name } } as const;
        setProblems((known) => [...known, problem]);
        continue;
      }
      setAdded((known) => addFiles(known, unzipped.files));
      if (unzipped.tooLarge.length) {
        const values = { files: unzipped.tooLarge.join(", ") };
        setProblems((known) => [...known, { key: "chat:import.files.tooLarge", values }]);
      }
    }
    setUnzipping(false);
  };

  const handleImport = async () => {
    const reader = readerRef.current;
    if (!contents || !reader) return;
    const chats = contents.chats.filter((chat) => selected.has(chat.id));
    const { uploads, documents } = plan;
    stoppedRef.current = false;
    setStopping(false);
    setResults([]);
    setUnused(plan.unused);
    setOnFiles(false);
    setProgress({ done: 0, total: chats.length });

    const isStopped = () => stoppedRef.current;
    const onResult = (result: FileResult) =>
      setResults((known) => [...known.filter(({ key }) => key !== result.key), result]);
    const uploader = createUploader(uploads, { upload, remove, onResult, isStopped });
    const outcome = await runImport(
      chats,
      {
        attach: (batch) => uploader.attach(batch.map((chat) => chat.id)),
        send: async (batch) => {
          const ids = batch.map((chat) => chat.id);
          const conversations = await reader.take(ids, uploader.uploaded);
          return (await mutateAsync(conversations)).results;
        },
        settle: uploader.settle,
      },
      isStopped,
      (done) => setProgress({ done, total: chats.length }),
    );
    uploader.settleRest();
    if (!outcome.stoppedBy) {
      outcome.stoppedBy = await createDocuments(documents, {
        find: findArtifacts,
        create: createArtifact,
        onResult,
        isStopped,
      });
    }
    setProgress(null);
    setReport(outcome);
    setSelected(new Set());
  };

  const handleStop = () => {
    stoppedRef.current = true;
    setStopping(true);
  };

  useEffect(
    () => () => {
      stoppedRef.current = true;
      readerRef.current?.close();
      readerRef.current = null;
    },
    [],
  );

  let step;
  if (progress) {
    step = (
      <div className="flex flex-col gap-3 p-5 pt-0">
        <p role="status">{t("chat:import.importing", progress)}</p>
        <progress value={progress.done} max={progress.total} className="w-full accent-primary" />
        <FileList results={results} />
        <p className="text-muted-foreground">{t("chat:import.keepOpen")}</p>
        <Button variant="outline" disabled={stopping} onClick={handleStop}>
          {stopping ? t("chat:import.stopping") : t("chat:import.stop")}
        </Button>
      </div>
    );
  } else if (report) {
    step = (
      <ImportReport
        report={report}
        files={results}
        unused={unused}
        onBack={() => setReport(null)}
        onClose={onClose}
      />
    );
  } else if (contents && onFiles) {
    step = (
      <FilesStep
        plan={plan}
        added={added.length}
        chats={selected.size}
        reading={unzipping}
        problems={problems}
        onAdd={(files) => void handleAdd(files)}
        onClear={() => {
          setAdded([]);
          setProblems([]);
        }}
        onBack={() => setOnFiles(false)}
        onImport={() => void handleImport()}
      />
    );
  } else if (contents) {
    step = (
      <Suspense fallback={<Skeleton className="m-5 mt-0 h-64" />}>
        <ChatPicker
          contents={contents}
          selected={selected}
          onSelect={setSelected}
          onBack={() => setContents(null)}
          onContinue={() => setOnFiles(true)}
        />
      </Suspense>
    );
  } else {
    step = (
      <PickStep reading={reading} failure={failure} onPick={(files) => void handlePick(files)} />
    );
  }

  return (
    <Dialog open onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={!progress}
        className="flex max-h-[calc(100dvh-2rem)] max-w-lg flex-col"
      >
        <DialogHeader>
          <DialogTitle>{report ? t("chat:import.done") : t("chat:import.title")}</DialogTitle>
          <DialogDescription>{t("chat:import.intro")}</DialogDescription>
        </DialogHeader>
        {step}
      </DialogContent>
    </Dialog>
  );
}
