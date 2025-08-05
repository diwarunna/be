import { Router } from 'express';
import { uploadExcel } from '../controllers/rest/UploadController';

const router = Router();

router.post('/upload-excel', uploadExcel);

export default router;
