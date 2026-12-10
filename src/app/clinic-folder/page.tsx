
"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import AppLayout from "@/components/AppLayout";
import LoadingScreen from "@/components/LoadingScreen";
import {
  Folder,
  FolderOpen,
  Plus,
  Search,
  Grid3X3,
  List,
  Upload,
  FileText,
  FileImage,
  File,
  MoreVertical,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Pencil,
  Archive,
  RotateCcw,
  FolderInput,
  X,
  Loader2,
} from "lucide-react";

type ClinicFolder = {
  id: number;
  name: string;
  parentFolderId: number | null;
  isArchived: boolean;
  createdAt: string;
  _count?: { documents: number };
};

type ClinicDocument = {
  id: number;
  patientId: number | null;
  folderId: number | null;
  fileName: string;
  fileType: string;
  fileSize: number | null;
  documentType: string | null;
  filePath: string | null;
  isArchived: boolean;
  createdAt: string;
};

type MenuTarget =
  | { type: "folder"; id: number }
  | { type: "document"; id: number }
  | null;

type ArchiveTarget = {
  type: "folder" | "document";
  id: number;
  name: string;
} | null;

type DocumentMenuPosition = {
  top: number;
  left: number;
};

const PAGE_SIZE = 10;

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("en-PH", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatSize(size: number | null) {
  if (!size) return "—";
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileIcon(fileType: string) {
  if (fileType.startsWith("image/")) return FileImage;
  if (fileType === "application/pdf") return FileText;
  return File;
}

function getDocumentType(document: ClinicDocument) {
  return document.documentType || "Clinic Document";
}

export default function ClinicFolderPage() {
  const [folders, setFolders] = useState<ClinicFolder[]>([]);
  const [documents, setDocuments] = useState<ClinicDocument[]>([]);
  const [currentFolderId, setCurrentFolderId] = useState<number | null>(null);
  const [currentFolderName, setCurrentFolderName] = useState("");

  const [loading, setLoading] = useState(true);
  const [isPageLoading, setIsPageLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [showArchived, setShowArchived] = useState(false);
  const [page, setPage] = useState(1);

  const [showFolderModal, setShowFolderModal] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [editingFolder, setEditingFolder] = useState<number | null>(null);

  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [documentType, setDocumentType] = useState("General Document");
  const [uploading, setUploading] = useState(false);

  const [showAddMenu, setShowAddMenu] = useState(false);
  const [menuTarget, setMenuTarget] = useState<MenuTarget>(null);

  const documentMenuButtonRef = useRef<HTMLButtonElement | null>(null);
  const [documentMenuPosition, setDocumentMenuPosition] =
    useState<DocumentMenuPosition | null>(null);

  const [showMoveModal, setShowMoveModal] = useState(false);
  const [moveTargetId, setMoveTargetId] = useState("");
  const [moveOptions, setMoveOptions] = useState<ClinicFolder[]>([]);
  const [movingTarget, setMovingTarget] = useState<MenuTarget>(null);

  const [message, setMessage] = useState("");

  // Custom archive confirmation modal
  const [archiveTarget, setArchiveTarget] = useState<ArchiveTarget>(null);
  const [archiving, setArchiving] = useState(false);

  const fetchContents = useCallback(async (showPageLoading = false) => {
    setLoading(true);

    if (showPageLoading) {
      setIsPageLoading(true);
    }

    setError("");

    try {
      const params = new URLSearchParams();

      if (currentFolderId !== null) {
        params.set("parentFolderId", String(currentFolderId));
      }

      if (showArchived) params.set("includeArchived", "true");

      const response = await fetch(
        `/api/clinic-folders?${params.toString()}`,
        { cache: "no-store" }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to load clinic folders.");
      }

      setFolders(data.folders || []);
      setDocuments(data.documents || []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load clinic folders."
      );
    } finally {
      setLoading(false);

      if (showPageLoading) {
        setIsPageLoading(false);
      }
    }
  }, [currentFolderId, showArchived]);

  useEffect(() => {
    fetchContents(true);
  }, [fetchContents]);

  useEffect(() => {
    setPage(1);
  }, [search, currentFolderId, showArchived]);

  // Position the file action menu outside the table's overflow container.
  useLayoutEffect(() => {
    if (menuTarget?.type !== "document") {
      setDocumentMenuPosition(null);
      return;
    }

    const updatePosition = () => {
      const button = documentMenuButtonRef.current;
      if (!button) return;

      const rect = button.getBoundingClientRect();

      const menuWidth = 160;
      const menuHeight = showArchived ? 44 : 88;
      const edgePadding = 8;
      const gap = 6;

      const spaceBelow = window.innerHeight - rect.bottom;
      const shouldOpenAbove =
        spaceBelow < menuHeight + gap &&
        rect.top > menuHeight + gap;

      let top = shouldOpenAbove
        ? rect.top - menuHeight - gap
        : rect.bottom + gap;

      const left = Math.max(
        edgePadding,
        Math.min(
          rect.right - menuWidth,
          window.innerWidth - menuWidth - edgePadding
        )
      );

      top = Math.max(
        edgePadding,
        Math.min(top, window.innerHeight - menuHeight - edgePadding)
      );

      setDocumentMenuPosition({ top, left });
    };

    updatePosition();

    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);

    const observer = new ResizeObserver(updatePosition);

    if (documentMenuButtonRef.current) {
      observer.observe(documentMenuButtonRef.current);
    }

    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
      observer.disconnect();
    };
  }, [menuTarget, showArchived]);

  const filteredFolders = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return folders;

    return folders.filter(
      (folder) =>
        folder.name.toLowerCase().includes(term) ||
        String(folder.id).includes(term)
    );
  }, [folders, search]);

  const filteredDocuments = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return documents;

    return documents.filter(
      (document) =>
        document.fileName.toLowerCase().includes(term) ||
        getDocumentType(document).toLowerCase().includes(term) ||
        String(document.id).includes(term)
    );
  }, [documents, search]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredDocuments.length / PAGE_SIZE)
  );

  const paginatedDocuments = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredDocuments.slice(start, start + PAGE_SIZE);
  }, [filteredDocuments, page]);

  function openFolder(folder: ClinicFolder) {
    setCurrentFolderId(folder.id);
    setCurrentFolderName(folder.name);
    setSearch("");
    setMenuTarget(null);
    setShowAddMenu(false);
  }

  function goBackToParent() {
    setCurrentFolderId(null);
    setCurrentFolderName("");
    setSearch("");
    setMenuTarget(null);
    setShowAddMenu(false);
  }

  async function saveFolder() {
    const name = folderName.trim();

    if (!name) {
      setMessage("Please enter a folder name.");
      return;
    }

    try {
      const url =
        editingFolder !== null
          ? `/api/clinic-folders/${editingFolder}`
          : "/api/clinic-folders";

      const response = await fetch(url, {
        method: editingFolder !== null ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingFolder !== null
            ? { name }
            : { name, parentFolderId: currentFolderId }
        ),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || "Unable to save folder.");
      }

      setShowFolderModal(false);
      setFolderName("");
      setEditingFolder(null);
      setMessage(
        editingFolder !== null
          ? "Folder renamed successfully."
          : "Folder created successfully."
      );
      await fetchContents();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Unable to save folder.");
    }
  }

  async function uploadDocument() {
    if (!uploadFile) {
      setMessage("Please select a file.");
      return;
    }

    setUploading(true);

    try {
      const formData = new FormData();
      formData.append("file", uploadFile);

      // Only include folderId when uploading inside a folder.
      // When null, the document is uploaded to the root.
      if (currentFolderId !== null) {
        formData.append("folderId", String(currentFolderId));
      }

      formData.append("documentType", documentType);

      const response = await fetch("/api/documents/upload", {
        method: "POST",
        body: formData,
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Upload failed.");

      setShowUploadModal(false);
      setUploadFile(null);
      setDocumentType("General Document");
      setMessage("Document uploaded successfully.");
      await fetchContents();
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : "Unable to upload document."
      );
    } finally {
      setUploading(false);
    }
  }

  async function updateFolder(
    folderId: number,
    body: Record<string, unknown>
  ) {
    const response = await fetch(`/api/clinic-folders/${folderId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Folder update failed.");
    return data;
  }

  async function updateDocument(
    documentId: number,
    body: Record<string, unknown>
  ) {
    const response = await fetch(`/api/documents/${documentId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.message || "Document update failed.");
    }
    return data;
  }

  // Open the custom archive confirmation modal.
  function archiveFolder(folder: ClinicFolder) {
    setArchiveTarget({
      type: "folder",
      id: folder.id,
      name: folder.name,
    });
    setMenuTarget(null);
  }

  function archiveDocument(document: ClinicDocument) {
    setArchiveTarget({
      type: "document",
      id: document.id,
      name: document.fileName,
    });
    setMenuTarget(null);
  }

  // Execute the archive only after the user confirms.
  async function confirmArchive() {
    if (!archiveTarget || archiving) return;

    setArchiving(true);

    try {
      if (archiveTarget.type === "folder") {
        await updateFolder(archiveTarget.id, { isArchived: true });
        setMessage("Folder archived successfully.");
      } else {
        await updateDocument(archiveTarget.id, { isArchived: true });
        setMessage("Document archived successfully.");
      }

      setArchiveTarget(null);
      await fetchContents();
    } catch (err) {
      setMessage(
        err instanceof Error
          ? err.message
          : "Unable to archive item."
      );
    } finally {
      setArchiving(false);
    }
  }

  async function restoreFolder(folder: ClinicFolder) {
    try {
      await updateFolder(folder.id, { isArchived: false });
      setMenuTarget(null);
      setMessage("Folder restored successfully.");
      await fetchContents();
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : "Unable to restore folder."
      );
    }
  }

  async function restoreDocument(document: ClinicDocument) {
    try {
      await updateDocument(document.id, { isArchived: false });
      setMenuTarget(null);
      setMessage("Document restored successfully.");
      await fetchContents();
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : "Unable to restore document."
      );
    }
  }

  async function openMoveModal(target: MenuTarget) {
    if (!target) return;

    try {
      const response = await fetch("/api/clinic-folders", {
        cache: "no-store",
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || "Unable to load folders.");
      }

      setMoveOptions(data.folders || []);
      setMovingTarget(target);
      setMoveTargetId("");
      setShowMoveModal(true);
      setMenuTarget(null);
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : "Unable to load folders."
      );
    }
  }

  async function moveItem() {
    if (!movingTarget) return;

    const folderId = moveTargetId === "" ? null : Number(moveTargetId);

    try {
      if (movingTarget.type === "folder") {
        await updateFolder(movingTarget.id, { parentFolderId: folderId });
      } else {
        await updateDocument(movingTarget.id, { folderId });
      }

      setShowMoveModal(false);
      setMovingTarget(null);
      setMessage("Item moved successfully.");
      await fetchContents();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Unable to move item.");
    }
  }

  function openDocument(document: ClinicDocument) {
    window.open(
      `/api/documents/${document.id}/file`,
      "_blank",
      "noopener,noreferrer"
    );
  }

  function editFolder(folder: ClinicFolder) {
    setEditingFolder(folder.id);
    setFolderName(folder.name);
    setShowFolderModal(true);
    setMenuTarget(null);
  }

  function openCreateFolder() {
    setEditingFolder(null);
    setFolderName("");
    setShowFolderModal(true);
  }

  const activeDocument =
    menuTarget?.type === "document"
      ? documents.find((item) => item.id === menuTarget.id)
      : undefined;

  if (isPageLoading) {
    return <LoadingScreen />;
  }

  return (
    <AppLayout>
      <main className="min-h-screen bg-[#F7F9FC] px-4 py-6 dark:bg-gray-950 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl space-y-5">
          {/* Page heading and search */}
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="shrink-0">
              <h1 className="text-2xl font-bold tracking-tight text-[#0F2F8F] dark:text-white sm:text-3xl">
                Clinic Folders
              </h1>

              <button
                onClick={goBackToParent}
                className="mt-2 text-sm font-semibold text-[#1E4FD8] hover:underline"
              >
                {currentFolderId === null ? "All folders" : "‹ All folders"}
              </button>

              {currentFolderId !== null && (
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                  {currentFolderName}
                </p>
              )}
            </div>

            <div className="flex w-full flex-col gap-3 sm:flex-row lg:w-auto lg:flex-none lg:items-center lg:justify-end">
              <div className="relative w-full min-w-0 sm:flex-1 lg:w-80 lg:flex-none">
                <Search
                  size={18}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={
                    currentFolderId === null
                      ? "Search folders..."
                      : "Search files and folders..."
                  }
                  className="w-full rounded-lg border border-[#CBD8EA] bg-white py-2.5 pl-10 pr-3 text-sm text-gray-700 outline-none transition placeholder:text-gray-400 focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-gray-700 dark:bg-gray-800 dark:text-white dark:focus:ring-blue-900"
                />
              </div>

              {/* Add dropdown — available at root and inside folders */}
              {!showArchived && (
                <div className="relative shrink-0">
                  <button
                    onClick={() =>
                      setShowAddMenu((current) => !current)
                    }
                    className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-[#1E4FD8] px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-900/10 transition hover:bg-blue-700 sm:px-5"
                    aria-expanded={showAddMenu}
                    aria-haspopup="true"
                  >
                    <Plus size={18} />
                    Add
                  </button>

                  {showAddMenu && (
                    <div className="absolute right-0 top-full z-40 mt-2 w-48 rounded-xl border border-gray-100 bg-white p-1.5 shadow-xl dark:border-gray-700 dark:bg-gray-800">
                      <button
                        onClick={() => {
                          setShowAddMenu(false);
                          openCreateFolder();
                        }}
                        className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-700"
                      >
                        <Folder size={17} className="text-[#1E4FD8]" />
                        New Folder
                      </button>

                      <button
                        onClick={() => {
                          setShowAddMenu(false);
                          setUploadFile(null);
                          setDocumentType("General Document");
                          setShowUploadModal(true);
                        }}
                        className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-700"
                      >
                        <Upload size={17} className="text-[#1E4FD8]" />
                        New File
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {message && (
            <div className="flex items-center justify-between rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-800 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-200">
              <span>{message}</span>
              <button onClick={() => setMessage("")}>
                <X size={16} />
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}

          {/* Folders */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-[#172033] dark:text-white">
                Folders{" "}
                <span className="text-gray-500">· {filteredFolders.length}</span>
              </h2>

              <div className="flex shrink-0 rounded-xl bg-[#F4F7FB] p-1 dark:bg-gray-800">
                <button
                  onClick={() => setViewMode("grid")}
                  title="Grid view"
                  aria-label="Grid view"
                  className={`flex items-center justify-center rounded-lg px-3 py-2.5 transition ${
                    viewMode === "grid"
                      ? "bg-white text-[#1E4FD8] shadow-sm dark:bg-gray-700 dark:text-blue-300"
                      : "text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white"
                  }`}
                >
                  <Grid3X3 size={18} />
                </button>

                <button
                  onClick={() => setViewMode("list")}
                  title="List view"
                  aria-label="List view"
                  className={`flex items-center justify-center rounded-lg px-3 py-2.5 transition ${
                    viewMode === "list"
                      ? "bg-white text-[#1E4FD8] shadow-sm dark:bg-gray-700 dark:text-blue-300"
                      : "text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white"
                  }`}
                >
                  <List size={18} />
                </button>
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center rounded-xl border border-[#E3EBF5] bg-white py-12 dark:border-gray-800 dark:bg-gray-900">
                <Loader2 className="animate-spin text-[#1E4FD8]" size={25} />
                <span className="ml-3 text-sm text-gray-500">
                  Loading folders...
                </span>
              </div>
            ) : filteredFolders.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#CBD8EA] bg-white px-5 py-10 text-center dark:border-gray-700 dark:bg-gray-900">
                <FolderOpen size={34} className="mx-auto text-blue-300" />
                <p className="mt-3 font-semibold text-gray-700 dark:text-gray-200">
                  No folders found
                </p>
                <p className="mt-1 text-sm text-gray-500">
                  Create a folder to start organizing clinic documents.
                </p>
              </div>
            ) : (
              <div
                className={
                  viewMode === "grid"
                    ? "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
                    : "space-y-3"
                }
              >
                {filteredFolders.map((folder) => (
                  <div
                    key={folder.id}
                    className={`group relative flex min-w-0 items-center justify-between gap-3 rounded-xl border border-[#E3EBF5] bg-white p-4 shadow-sm transition hover:border-blue-200 hover:shadow-md dark:border-gray-800 dark:bg-gray-900 dark:hover:border-blue-900 ${
                      viewMode === "list" ? "w-full" : "min-h-[92px]"
                    }`}
                  >
                    <button
                      onClick={() => openFolder(folder)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <div className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-xl bg-[#E6EFFB] text-[#1E4FD8] dark:bg-blue-950">
                        <Folder size={26} fill="currentColor" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-[15px] font-bold text-[#172033] dark:text-white">
                          {folder.name}
                        </p>
                        <p className="mt-1 truncate text-xs text-gray-500 dark:text-gray-400">
                          FLD-{String(folder.id).padStart(4, "0")} ·{" "}
                          {folder._count?.documents ?? 0} files
                        </p>
                      </div>
                    </button>

                    <div className="relative shrink-0">
                      <button
                        onClick={() =>
                          setMenuTarget(
                            menuTarget?.type === "folder" &&
                              menuTarget.id === folder.id
                              ? null
                              : { type: "folder", id: folder.id }
                          )
                        }
                        className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"
                        title="Folder actions"
                      >
                        <MoreVertical size={19} />
                      </button>

                      {menuTarget?.type === "folder" &&
                        menuTarget.id === folder.id && (
                          <div className="absolute right-0 top-10 z-30 w-44 rounded-xl border border-gray-100 bg-white p-1 shadow-xl dark:border-gray-700 dark:bg-gray-800">
                            {showArchived ? (
                              <button
                                onClick={() => restoreFolder(folder)}
                                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-700"
                              >
                                <RotateCcw size={15} /> Restore
                              </button>
                            ) : (
                              <>
                                <button
                                  onClick={() => editFolder(folder)}
                                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-700"
                                >
                                  <Pencil size={15} /> Rename
                                </button>
                                <button
                                  onClick={() =>
                                    openMoveModal({
                                      type: "folder",
                                      id: folder.id,
                                    })
                                  }
                                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-700"
                                >
                                  <FolderInput size={15} /> Move
                                </button>
                                <button
                                  onClick={() => archiveFolder(folder)}
                                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                                >
                                  <Archive size={15} /> Archive
                                </button>
                              </>
                            )}
                          </div>
                        )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Files — displayed below folders at every level */}
          <section className="space-y-3">
            <div>
              <h2 className="text-base font-bold text-[#172033] dark:text-white">
                Files{" "}
                <span className="text-gray-500">
                  · {filteredDocuments.length}
                </span>
              </h2>
            </div>

            <div className="overflow-hidden rounded-xl border border-[#E3EBF5] bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
              {loading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2
                    className="animate-spin text-[#1E4FD8]"
                    size={24}
                  />
                  <span className="ml-3 text-sm text-gray-500">
                    Loading files...
                  </span>
                </div>
              ) : filteredDocuments.length === 0 ? (
                <div className="px-5 py-10 text-center">
                  <FileText size={32} className="mx-auto text-gray-300" />
                  <p className="mt-3 font-medium text-gray-600 dark:text-gray-300">
                    No files found
                  </p>
                  <p className="mt-1 text-sm text-gray-400">
                    Upload a document to see it here.
                  </p>
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-sm">
                      <thead className="border-b border-[#E3EBF5] bg-[#F7F9FC] text-xs uppercase tracking-wide text-gray-500 dark:border-gray-800 dark:bg-gray-800/60 dark:text-gray-400">
                        <tr>
                          <th className="px-5 py-4 font-semibold">
                            File name
                          </th>
                          <th className="px-5 py-4 font-semibold">
                            Document type
                          </th>
                          <th className="px-5 py-4 font-semibold">
                            File size
                          </th>
                          <th className="px-5 py-4 font-semibold">
                            Date uploaded
                          </th>
                          <th className="px-5 py-4 text-right font-semibold">
                            Actions
                          </th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-[#E3EBF5] dark:divide-gray-800">
                        {paginatedDocuments.map((document) => {
                          const Icon = getFileIcon(document.fileType);

                          return (
                            <tr
                              key={document.id}
                              className="transition hover:bg-[#F7F9FC] dark:hover:bg-gray-800/50"
                            >
                              <td className="px-5 py-4">
                                <div className="flex items-center gap-3">
                                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#E6EFFB] text-[#1E4FD8] dark:bg-blue-950">
                                    <Icon size={18} />
                                  </div>
                                  <div className="min-w-0">
                                    <p className="max-w-xs truncate font-semibold text-gray-800 dark:text-gray-100">
                                      {document.fileName}
                                    </p>
                                    <p className="text-xs text-gray-400">
                                      ID: {document.id}
                                    </p>
                                  </div>
                                </div>
                              </td>

                              <td className="px-5 py-4 text-gray-600 dark:text-gray-300">
                                {getDocumentType(document)}
                              </td>

                              <td className="px-5 py-4 text-gray-500 dark:text-gray-400">
                                {formatSize(document.fileSize)}
                              </td>

                              <td className="px-5 py-4 text-gray-500 dark:text-gray-400">
                                {formatDate(document.createdAt)}
                              </td>

                              <td className="px-5 py-4">
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    onClick={() => openDocument(document)}
                                    title="View document"
                                    className="rounded-lg p-2 text-gray-500 hover:bg-blue-50 hover:text-[#1E4FD8] dark:text-gray-400 dark:hover:bg-blue-950"
                                  >
                                    <Eye size={17} />
                                  </button>

                                  <a
                                    href={`/api/documents/${document.id}/file`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Open document"
                                    className="rounded-lg p-2 text-gray-500 hover:bg-blue-50 hover:text-[#1E4FD8] dark:text-gray-400 dark:hover:bg-blue-950"
                                  >
                                    <Download size={17} />
                                  </a>

                                  <button
                                    ref={
                                      menuTarget?.type === "document" &&
                                      menuTarget.id === document.id
                                        ? documentMenuButtonRef
                                        : null
                                    }
                                    onClick={() =>
                                      setMenuTarget((current) =>
                                        current?.type === "document" &&
                                        current.id === document.id
                                          ? null
                                          : {
                                              type: "document",
                                              id: document.id,
                                            }
                                      )
                                    }
                                    title="More actions"
                                    aria-label="More file actions"
                                    className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"
                                  >
                                    <MoreVertical size={17} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination */}
                  <div className="flex flex-col gap-3 border-t border-[#E3EBF5] px-4 py-4 dark:border-gray-800 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                      Showing{" "}
                      <span className="font-semibold text-gray-700 dark:text-gray-200">
                        {filteredDocuments.length === 0
                          ? 0
                          : (page - 1) * PAGE_SIZE + 1}
                      </span>
                      {"–"}
                      <span className="font-semibold text-gray-700 dark:text-gray-200">
                        {Math.min(
                          page * PAGE_SIZE,
                          filteredDocuments.length
                        )}
                      </span>{" "}
                      of{" "}
                      <span className="font-semibold text-gray-700 dark:text-gray-200">
                        {filteredDocuments.length}
                      </span>{" "}
                      files
                    </p>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() =>
                          setPage((current) => Math.max(1, current - 1))
                        }
                        disabled={page === 1}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E3EBF5] px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                      >
                        <ChevronLeft size={16} />
                        Previous
                      </button>

                      <span className="px-2 text-sm text-gray-600 dark:text-gray-300">
                        Page {page} of {totalPages}
                      </span>

                      <button
                        onClick={() =>
                          setPage((current) =>
                            Math.min(totalPages, current + 1)
                          )
                        }
                        disabled={page >= totalPages}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E3EBF5] px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                      >
                        Next
                        <ChevronRight size={16} />
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </section>

          {/* File action menu rendered outside the table */}
          {menuTarget?.type === "document" &&
            activeDocument &&
            documentMenuPosition &&
            createPortal(
              <div
                className="fixed z-[100] w-40 rounded-xl border border-gray-100 bg-white p-1 shadow-xl dark:border-gray-700 dark:bg-gray-800"
                style={{
                  top: documentMenuPosition.top,
                  left: documentMenuPosition.left,
                }}
              >
                {showArchived ? (
                  <button
                    onClick={() => restoreDocument(activeDocument)}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-700"
                  >
                    <RotateCcw size={15} />
                    Restore
                  </button>
                ) : (
                  <>
                    <button
                      onClick={() =>
                        openMoveModal({
                          type: "document",
                          id: activeDocument.id,
                        })
                      }
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-700"
                    >
                      <FolderInput size={15} />
                      Move
                    </button>

                    <button
                      onClick={() => archiveDocument(activeDocument)}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                    >
                      <Archive size={15} />
                      Archive
                    </button>
                  </>
                )}
              </div>,
              document.body
            )}
        </div>
      </main>

      {/* Archive confirmation modal */}
      {archiveTarget && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-gray-900"
            role="dialog"
            aria-modal="true"
            aria-labelledby="archive-modal-title"
          >
            <div className="flex items-start justify-between">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400">
                <Archive size={23} />
              </div>

              <button
                onClick={() => setArchiveTarget(null)}
                disabled={archiving}
                className="rounded-lg p-2 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 disabled:opacity-50 dark:hover:bg-gray-800 dark:hover:text-white"
                aria-label="Close confirmation"
              >
                <X size={19} />
              </button>
            </div>

            <h3
              id="archive-modal-title"
              className="mt-4 text-lg font-bold text-gray-900 dark:text-white"
            >
              Archive {archiveTarget.type}?
            </h3>

            <p className="mt-2 break-words text-sm leading-6 text-gray-600 dark:text-gray-300">
              Are you sure you want to archive{" "}
              <span className="font-semibold text-gray-900 dark:text-white">
                "{archiveTarget.name}"
              </span>
              ? You can restore it later from the archived items.
            </p>

            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setArchiveTarget(null)}
                disabled={archiving}
                className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-600 transition hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
              >
                Cancel
              </button>

              <button
                onClick={confirmArchive}
                disabled={archiving}
                className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {archiving && (
                  <Loader2 size={16} className="animate-spin" />
                )}
                {archiving ? "Archiving..." : "Confirm Archive"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / rename folder modal */}
      {showFolderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-gray-900">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                {editingFolder !== null ? "Rename folder" : "Create new folder"}
              </h3>
              <button
                onClick={() => setShowFolderModal(false)}
                className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <X size={19} />
              </button>
            </div>

            {editingFolder === null && currentFolderId !== null && (
              <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
                This folder will be created inside{" "}
                <span className="font-semibold text-[#1E4FD8]">
                  {currentFolderName}
                </span>.
              </p>
            )}

            <label className="mt-5 block text-sm font-medium text-gray-700 dark:text-gray-300">
              Folder name
            </label>

            <input
              autoFocus
              value={folderName}
              onChange={(event) => setFolderName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") saveFolder();
              }}
              maxLength={100}
              placeholder="Enter folder name"
              className="mt-2 w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            />

            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setShowFolderModal(false)}
                className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
              >
                Cancel
              </button>

              <button
                onClick={saveFolder}
                className="rounded-lg bg-[#1E4FD8] px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                {editingFolder !== null ? "Save changes" : "Create folder"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upload document modal */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-gray-900">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                Upload document
              </h3>
              <button
                onClick={() => setShowUploadModal(false)}
                className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <X size={19} />
              </button>
            </div>

            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Uploading into:{" "}
              <span className="font-semibold text-[#1E4FD8]">
                {currentFolderId === null
                  ? "Clinic Folders (root)"
                  : currentFolderName}
              </span>
            </p>

            <label className="mt-5 block text-sm font-medium text-gray-700 dark:text-gray-300">
              Select file
            </label>

            <input
              type="file"
              accept=".jpg,.jpeg,.png,.webp,.pdf,.docx"
              onChange={(event) =>
                setUploadFile(event.target.files?.[0] || null)
              }
              className="mt-2 block w-full rounded-xl border border-gray-200 p-3 text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-blue-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
            />

            <p className="mt-2 text-xs text-gray-400">
              JPG, JPEG, PNG, WEBP, PDF, or DOCX · Maximum 4 MB
            </p>

            <label className="mt-5 block text-sm font-medium text-gray-700 dark:text-gray-300">
              Document type
            </label>

            <select
              value={documentType}
              onChange={(event) => setDocumentType(event.target.value)}
              className="mt-2 w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-blue-500 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            >
              <option>General Document</option>
              <option>Medical Record</option>
              <option>Visitation Log</option>
              <option>Medicine Log</option>
              <option>Health Record</option>
              <option>Other</option>
            </select>

            {uploadFile && (
              <p className="mt-3 truncate text-sm text-gray-500">
                Selected: {uploadFile.name}
              </p>
            )}

            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setShowUploadModal(false)}
                disabled={uploading}
                className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
              >
                Cancel
              </button>

              <button
                onClick={uploadDocument}
                disabled={uploading || !uploadFile}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1E4FD8] px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {uploading && <Loader2 size={16} className="animate-spin" />}
                {uploading ? "Uploading..." : "Upload"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Move modal */}
      {showMoveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-gray-900">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                Move item
              </h3>
              <button
                onClick={() => setShowMoveModal(false)}
                className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <X size={19} />
              </button>
            </div>

            <label className="mt-5 block text-sm font-medium text-gray-700 dark:text-gray-300">
              Destination folder
            </label>

            <select
              value={moveTargetId}
              onChange={(event) => setMoveTargetId(event.target.value)}
              className="mt-2 w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-blue-500 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            >
              <option value="">Clinic Folders (root)</option>

              {moveOptions
                .filter(
                  (folder) =>
                    !(
                      movingTarget?.type === "folder" &&
                      folder.id === movingTarget.id
                    )
                )
                .map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name} (ID: {folder.id})
                  </option>
                ))}
            </select>

            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setShowMoveModal(false)}
                className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
              >
                Cancel
              </button>

              <button
                onClick={moveItem}
                className="rounded-lg bg-[#1E4FD8] px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Move
              </button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
