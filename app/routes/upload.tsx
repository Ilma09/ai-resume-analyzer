import React, { useState } from "react";
import Navbar from '~/components/Navbar';
import FileUploader from "~/components/FileUploader";
import { usePuterStore } from "~/lib/puter";
import { useNavigate } from "react-router";
import { convertPdfToImage } from "~/lib/pdf2img";
import { generateUUID } from "~/lib/utils";
import { prepareInstructions } from "~/constants";

const withTimeout = <T,>(promise: Promise<T>, ms: number, label: string): Promise<T> => {
    const timeout = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Timeout: ${label} took longer than ${ms / 1000}s`)), ms)
    );
    return Promise.race([promise, timeout]);
};

const Upload = () => {
    const { fs, ai, kv } = usePuterStore();
    const navigate = useNavigate();
    const [isProcessing, setIsProcessing] = useState(false);
    const [statusText, setStatusText] = useState('');
    const [file, setFile] = useState<File | null>(null);

    const handleFileSelect = (selectedFile: File | null) => {
        setFile(selectedFile);
    };

    const handleAnalyze = async ({
                                     companyName,
                                     jobTitle,
                                     jobDescription,
                                     file,
                                 }: {
        companyName: string;
        jobTitle: string;
        jobDescription: string;
        file: File;
    }) => {
        setIsProcessing(true);

        try {
            setStatusText('Uploading the file...');
            console.log('📤 Uploading file...');
            const uploadedFile = await fs.upload([file]);
            if (!uploadedFile) return setStatusText('Error: Failed to upload file');
            console.log('✅ File uploaded:', uploadedFile.path);

            setStatusText('Converting to image...');
            console.log('🖼️ Converting to image...');
            const imageFile = await convertPdfToImage(file);
            if (!imageFile.file) return setStatusText('Error: Failed to convert image file');
            console.log('✅ Image converted');

            setStatusText('Uploading image...');
            console.log('📤 Uploading image...');
            const uploadedImage = await fs.upload([imageFile.file]);
            if (!uploadedImage) return setStatusText('Error: Failed to upload image');
            console.log('✅ Image uploaded:', uploadedImage.path);

            setStatusText('Preparing data...');
            const uuid = generateUUID();
            const data: any = {
                id: uuid,
                resumePath: uploadedFile.path,
                imagePath: uploadedImage.path,
                companyName,
                jobTitle,
                jobDescription,
                feedback: '',
            };
            await kv.set(`resume:${uuid}`, JSON.stringify(data));
            console.log('✅ Data saved to kv');

            setStatusText('Analyzing your resume...');
            console.log('🤖 Calling ai.feedback with path:', uploadedFile.path);

            // ✅ ai.feedback exists in puter.ts and uses puter_path internally
            // it accepts the uploaded file path + instruction string
            const response = await withTimeout(
                ai.feedback(
                    uploadedFile.path,
                    prepareInstructions({ jobTitle, jobDescription })
                ),
                60000,
                'AI feedback'
            );

            console.log('✅ Raw AI response:', response);
            if (!response) return setStatusText('Error: Failed to analyze resume');

            // ✅ safely extract text using cast since AIResponse shape varies
            const raw = response as any;
            const feedbackText: string | null =
                raw?.message?.content?.[0]?.text
                ?? raw?.message?.content
                ?? raw?.content?.[0]?.text
                ?? raw?.text
                ?? null;

            console.log('✅ Feedback text:', feedbackText);
            if (!feedbackText) return setStatusText('Error: Empty response from AI');

            data.feedback = JSON.parse(feedbackText);
            await kv.set(`resume:${uuid}`, JSON.stringify(data));
            console.log('✅ Feedback saved:', data);

            setStatusText('Analysis complete, redirecting...');
            navigate(`/resume/${uuid}`);

        } catch (err) {
            console.error('❌ Error during analysis:', err);
            setStatusText(`Error: ${err instanceof Error ? err.message : String(err)}`);
            setIsProcessing(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const form = e.currentTarget.closest('form');
        if (!form) return;

        const formData = new FormData(form);
        const companyName = formData.get('company-name') as string;
        const jobTitle = formData.get('job-title') as string;
        const jobDescription = formData.get('job-description') as string;

        if (!file) return;
        await handleAnalyze({ companyName, jobTitle, jobDescription, file });
    };

    return (
        <main className="bg-[url('/images/bg-main.svg')] bg-cover">
            <Navbar />
            <section className="main-section">
                <div className="page-heading py-16">
                    <h1>Smart feedback for your dream job</h1>
                    {isProcessing ? (
                        <>
                            <h2>{statusText}</h2>
                            <img
                                src="/images/resume-scan.gif"
                                alt="Scanning resume..."
                                className="w-full"
                            />
                        </>
                    ) : (
                        <h2>Drop your resume for an ATS and improvement tips</h2>
                    )}
                    {!isProcessing && (
                        <form
                            id="upload-form"
                            onSubmit={handleSubmit}
                            className="flex flex-col items-center gap-4 mt-8"
                        >
                            <div className="form-div">
                                <label htmlFor="company-name">Company Name</label>
                                <input
                                    type="text"
                                    id="company-name"
                                    name="company-name"
                                    placeholder="Company Name"
                                />
                            </div>
                            <div className="form-div">
                                <label htmlFor="job-title">Job Title</label>
                                <input
                                    type="text"
                                    id="job-title"
                                    name="job-title"
                                    placeholder="Job Title"
                                />
                            </div>
                            <div className="form-div">
                                <label htmlFor="job-description">Job Description</label>
                                <textarea
                                    rows={5}
                                    id="job-description"
                                    name="job-description"
                                    placeholder="Job Description"
                                />
                            </div>
                            <div className="form-div">
                                <label htmlFor="uploader">Upload Resume</label>
                                <FileUploader onFileSelect={handleFileSelect} />
                            </div>
                            <button className="primary-button" type="submit">
                                <p>Analyze Resume</p>
                            </button>
                        </form>
                    )}
                </div>
            </section>
        </main>
    );
};

export default Upload;