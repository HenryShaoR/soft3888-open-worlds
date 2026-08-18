import { useState, useRef, type DragEvent, type ChangeEvent } from "react";
import {
  UploadCloud,
  X,
  FileCheck,
  RotateCw,
  ImageIcon,
} from "lucide-react";
import { Button } from "../UI/Button";

export interface ImagePickerProps {
  value: string;
  onChange: (previewUrl: string) => void;
  selectedFile: File | null;
  onFileChange: (file: File | null) => void;
  disabled?: boolean;
  maxSizeBytes?: number;
}

export function ImagePicker({
  value,
  onChange,
  selectedFile,
  onFileChange,
  disabled = false,
  maxSizeBytes = 10 * 1024 * 1024,
}: ImagePickerProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const handleProcessFile = (file: File) => {
    setFileError("");

    // Validate type
    if (!file.type.startsWith("image/")) {
      setFileError("Only image files (JPG, PNG, WEBP, GIF) are supported.");
      return;
    }

    // Validate size
    if (file.size > maxSizeBytes) {
      const maxMb = Math.round(maxSizeBytes / (1024 * 1024));
      setFileError(`Image size exceeds ${maxMb}MB limit. Please choose a smaller file.`);
      return;
    }

    // Create local object URL for instant preview
    const previewUrl = URL.createObjectURL(file);
    onFileChange(file);
    onChange(previewUrl);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    if (disabled) return;

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      handleProcessFile(file);
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      handleProcessFile(file);
    }
  };

  const handleClear = () => {
    onFileChange(null);
    onChange("");
    setFileError("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-3">
      {/* Hidden Native File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={handleFileInputChange}
        disabled={disabled}
        className="hidden"
        id="world-cover-file-input"
      />

      {/* Main Drag & Drop Zone */}
      {!value ? (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => !disabled && fileInputRef.current?.click()}
          className={`relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-all duration-200 cursor-pointer ${
            isDragging
              ? "border-[#8d74ff] bg-[#8d74ff]/15 ring-4 ring-[#8d74ff]/25 scale-[1.01]"
              : "border-white/[0.14] bg-white/[0.02] hover:border-white/[0.28] hover:bg-white/[0.04]"
          } ${disabled ? "opacity-50 pointer-events-none" : ""}`}
        >
          <div
            className={`flex h-14 w-14 items-center justify-center rounded-2xl border transition-transform duration-300 ${
              isDragging
                ? "border-[#8d74ff] bg-[#8d74ff]/25 text-[#d8cbff] scale-110"
                : "border-white/[0.1] bg-white/[0.05] text-[#b6a0ff]"
            }`}
          >
            <UploadCloud className="h-7 w-7" />
          </div>

          <h4 className="mt-4 text-sm font-bold text-white">
            {isDragging ? "Drop your image here" : "Drag and drop your cover image here"}
          </h4>

          <p className="mt-1 text-xs text-[#8c91a0]">
            or <span className="font-semibold text-[#b6a0ff] underline">click to browse files</span> from your device
          </p>

          <p className="mt-3 text-[11px] text-[#6b6f7d]">
            Supports JPG, PNG, WEBP, GIF • Auto-compressed & sanitized
          </p>
        </div>
      ) : (
        /* Selected Image Preview & File Meta */
        <div className="relative overflow-hidden rounded-2xl border border-white/[0.12] bg-[#0c0f17] shadow-[0_12px_36px_rgba(0,0,0,0.45)]">
          <div className="relative h-44 sm:h-52 w-full">
            <img
              src={value}
              alt="Cover Preview"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#090c12] via-black/20 to-black/40" />

            {/* Top Left Badge */}
            <div className="absolute top-3 left-3 flex items-center gap-1.5 rounded-full bg-black/70 backdrop-blur-md border border-white/15 px-3 py-1 text-[11px] font-semibold text-white shadow">
              {selectedFile ? (
                <>
                  <FileCheck className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Custom Upload</span>
                </>
              ) : (
                <>
                  <ImageIcon className="h-3.5 w-3.5 text-[#b6a0ff]" />
                  <span>Cover Banner</span>
                </>
              )}
            </div>

            {/* Top Right Clear Button */}
            <button
              type="button"
              onClick={handleClear}
              disabled={disabled}
              className="absolute top-3 right-3 rounded-full bg-black/70 backdrop-blur-md border border-white/15 p-1.5 text-white/80 hover:bg-white/20 hover:text-white transition-colors cursor-pointer"
              title="Remove image"
            >
              <X className="h-4 w-4" />
            </button>

            {/* Bottom Actions & File Information */}
            <div className="absolute inset-x-4 bottom-3 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                {selectedFile ? (
                  <p className="truncate text-xs font-semibold text-white drop-shadow">
                    {selectedFile.name} ({formatFileSize(selectedFile.size)})
                  </p>
                ) : (
                  <p className="truncate text-xs font-semibold text-white drop-shadow">
                    Active Cover Image
                  </p>
                )}
                <p className="text-[10px] text-[#b6a0ff]">
                  Ready to be compressed and attached to realm
                </p>
              </div>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={disabled}
                leftIcon={<RotateCw className="h-3.5 w-3.5" />}
              >
                Change Image
              </Button>
            </div>
          </div>
        </div>
      )}

      {fileError && (
        <p className="text-xs font-medium text-red-400 flex items-center gap-1.5">
          <span>{fileError}</span>
        </p>
      )}
    </div>
  );
}

export default ImagePicker;
