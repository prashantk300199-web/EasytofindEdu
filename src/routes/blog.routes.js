import express from 'express';
import {
  createBlog, getAllBlogs, getBlogBySlug, deleteBlog, updateBlog,
  getBlogById, uploadBlogImage,
} from '../controllers/blog.controller.js';
import { authenticateAdmin } from '../middlewares/auth.js';
import { upload } from '../middlewares/uploadInstiture.js';

const router = express.Router();
const cover = upload.fields([{ name: 'coverImage', maxCount: 1 }]);

router.get('/', getAllBlogs);
router.get('/admin/list', authenticateAdmin, getAllBlogs);
router.get('/admin/:id', authenticateAdmin, getBlogById);
router.get('/:slug', getBlogBySlug);

router.post('/upload-image', authenticateAdmin, upload.single('image'), uploadBlogImage);
router.post('/', authenticateAdmin, cover, createBlog);
router.put('/:id', authenticateAdmin, cover, updateBlog);
router.delete('/:id', authenticateAdmin, deleteBlog);

export default router;
