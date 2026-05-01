export interface PdfConversionResult {
    imageUrl: string;
    file: File | null;
    error?: string;
}

let pdfjsLib: any = null;
let loadPromise: Promise<any> | null = null;

async function loadPdfJs(): Promise<any> {
    if (pdfjsLib) return pdfjsLib;
    if (loadPromise) return loadPromise;

    loadPromise = import("pdfjs-dist").then((lib) => {
        const version = lib.version;
        console.log("✅ pdfjs version:", version);

        // Use unpkg instead of cdnjs — more reliable version matching
        lib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${version}/build/pdf.worker.min.mjs`;
        console.log("✅ Worker src:", lib.GlobalWorkerOptions.workerSrc);

        pdfjsLib = lib;
        return lib;
    }).catch((err) => {
        console.error("❌ Failed to load pdfjs:", err);
        loadPromise = null;
        throw err;
    });

    return loadPromise;
}

export async function convertPdfToImage(
    file: File
): Promise<PdfConversionResult> {
    try {
        console.log("📄 Converting PDF:", file.name, "size:", file.size);
        const lib = await loadPdfJs();

        const arrayBuffer = await file.arrayBuffer();
        console.log("✅ ArrayBuffer ready, size:", arrayBuffer.byteLength);

        const loadingTask = lib.getDocument({ data: arrayBuffer });
        const pdf = await loadingTask.promise;
        console.log("✅ PDF loaded, pages:", pdf.numPages);

        const page = await pdf.getPage(1);
        console.log("✅ Page 1 loaded");

        const viewport = page.getViewport({ scale: 4 });
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");

        if (!context) {
            return {
                imageUrl: "",
                file: null,
                error: "Failed to get canvas context",
            };
        }

        canvas.width = viewport.width;
        canvas.height = viewport.height;
        console.log("✅ Canvas:", canvas.width, "x", canvas.height);

        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = "high";

        await page.render({ canvasContext: context, viewport }).promise;
        console.log("✅ Page rendered");

        return new Promise((resolve) => {
            canvas.toBlob(
                (blob) => {
                    if (blob) {
                        console.log("✅ Blob created, size:", blob.size);
                        const originalName = file.name.replace(/\.pdf$/i, "");
                        const imageFile = new File([blob], `${originalName}.png`, {
                            type: "image/png",
                        });
                        resolve({
                            imageUrl: URL.createObjectURL(blob),
                            file: imageFile,
                        });
                    } else {
                        console.error("❌ canvas.toBlob returned null");
                        resolve({
                            imageUrl: "",
                            file: null,
                            error: "Failed to create image blob",
                        });
                    }
                },
                "image/png",
                1.0
            );
        });
    } catch (err) {
        console.error("❌ convertPdfToImage error:", err);
        return {
            imageUrl: "",
            file: null,
            error: `Failed to convert PDF: ${err}`,
        };
    }
}