import { Request, Response } from 'express';
import * as fs from 'fs';
import * as path from 'path';

import { toSnakeCase } from '../../utils/strings.utils';

import { UploadStatus } from '@prisma/client';
import prisma from '../../utils/prisma';
import { csvToJson } from '$utils/csv.utils';


// Fungsi parsing multipart/form-data dan simpan file ke disk
function parseMultipartAndSaveFile(req: Request, saveDir: string): Promise<{ filename: string, filepath: string }> {
    return new Promise((resolve, reject) => {
        let data = Buffer.alloc(0);
        req.on('data', chunk => {
            data = Buffer.concat([data, chunk]);
        });
        req.on('end', () => {
            const contentType = req.headers['content-type'];
            if (!contentType || !contentType.startsWith('multipart/form-data')) {
                return reject(new Error('Invalid content-type'));
            }
            const boundaryStr = '--' + contentType.split('boundary=')[1];
            let start = 0;
            while (start < data.length) {
                let boundaryIdx = data.indexOf(boundaryStr, start, 'utf8');
                if (boundaryIdx === -1) break;
                let nextBoundaryIdx = data.indexOf(boundaryStr, boundaryIdx + boundaryStr.length, 'utf8');
                if (nextBoundaryIdx === -1) nextBoundaryIdx = data.length;
                const part = data.slice(boundaryIdx + boundaryStr.length, nextBoundaryIdx);
                const partStr = part.toString();
                if (partStr.includes('Content-Disposition')) {
                    const match = partStr.match(/filename="(.+?)"/);
                    if (match) {
                        const filename = match[1];
                        const headerEnd = part.indexOf('\r\n\r\n');
                        if (headerEnd === -1) continue;
                        const fileStart = headerEnd + 4;
                        let fileEnd = part.length;
                        if (part.slice(part.length - 2).toString() === '\r\n') {
                            fileEnd -= 2;
                        }
                        const fileBuffer = part.slice(fileStart, fileEnd);
                        if (!fs.existsSync(saveDir)) fs.mkdirSync(saveDir, { recursive: true });
                        const filepath = path.join(saveDir, filename);
                        fs.writeFileSync(filepath, fileBuffer);
                        return resolve({ filename, filepath });
                    }
                }
                start = nextBoundaryIdx;
            }
            reject(new Error('No file found'));
        });
        req.on('error', err => reject(err));
    });
}



// Proses insert ke Product di background dari file dan update status UploadProcess
async function processCsvFileToDb(processId: number, filepath: string) {
    const BATCH_SIZE = 1000;
    try {
        const csvString = fs.readFileSync(filepath, 'utf8');
        let jsonData = csvToJson(csvString);
        jsonData = jsonData.map((item: any) => {
            const mapped: any = {};
            for (const key in item) {
                if (key.toLowerCase() === 'index') continue;
                const newKey = toSnakeCase(key);
                mapped[newKey] = item[key];
            }
            return mapped;
        });
        for (let i = 0; i < jsonData.length; i += BATCH_SIZE) {
            const batch = jsonData.slice(i, i + BATCH_SIZE);
            await prisma.product.createMany({ data: batch, skipDuplicates: true });
            console.log(`UploadProcess ${processId}: inserted ${Math.min(i + BATCH_SIZE, jsonData.length)} / ${jsonData.length}`);
        }
        await prisma.uploadProcess.update({
            where: { id: processId },
            data: { status: UploadStatus.done }
        });
        console.log(`UploadProcess ${processId} selesai (done)`);
        // Hapus file setelah selesai
        fs.unlinkSync(filepath);
    } catch (err) {
        await prisma.uploadProcess.update({
            where: { id: processId },
            data: { status: UploadStatus.failed }
        });
        console.error(`UploadProcess ${processId} gagal:`, err);
    }
}



export async function uploadExcel(req: Request, res: Response) {
    try {
        const saveDir = path.join(__dirname, '../../../uploads');
        const { filename, filepath } = await parseMultipartAndSaveFile(req, saveDir);
        // Insert UploadProcess status inprogress
        const uploadProcess = await prisma.uploadProcess.create({
            data: { filename, status: UploadStatus.inprogress }
        });
        // Proses insert ke Product di background dari file
        processCsvFileToDb(uploadProcess.id, filepath);
        res.status(200).json({ message: 'Upload diproses di background', filename, processId: uploadProcess.id });
    } catch (err: any) {
        res.status(400).json({ error: err.message });
    }
}
