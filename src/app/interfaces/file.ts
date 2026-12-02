// Cloudinary upload result type (simplified + safe for memoryStorage)
export type ICloudinaryUploadResult = {
  asset_id?: string;
  public_id: string;
  version?: number;
  version_id?: string;
  signature?: string;
  width?: number;
  height?: number;
  format?: string;
  resource_type?: string;
  created_at?: string; // ISO date string
  tags?: string[];
  bytes?: number;
  type?: string;
  etag?: string;
  placeholder?: boolean;
  url?: string;
  secure_url: string;
  asset_folder?: string;
  display_name?: string;
  overwritten?: boolean;
  original_filename?: string;
  api_key?: string;
  folder?: string;
};

// File type for memoryStorage
export type IFile = {
  fieldname: string;
  originalname: string;
  encoding: string;
  mimetype: string;
  size: number;
  buffer: Buffer; // memoryStorage buffer
  // Optional fields if diskStorage used locally
  destination?: string;
  filename?: string;
  path?: string;
};
