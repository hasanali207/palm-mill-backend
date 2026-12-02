import { v2 as cloudinary } from "cloudinary";
import multer from "multer";
import { ICloudinaryUploadResult, IFile } from "../app/interfaces/file";

const storage = multer.memoryStorage(); // diskStorage বাদ
const upload = multer({ storage });

const uploadToCloudinary = async (
  file: IFile
): Promise<ICloudinaryUploadResult> => {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      { folder: "banners" },
      (error, result) => {
        if (error) return reject(error);
        resolve(result as ICloudinaryUploadResult);
      }
    );
    uploadStream.end(file.buffer);
  });
};

export const fileUploader = {
  upload,
  uploadToCloudinary,
};
