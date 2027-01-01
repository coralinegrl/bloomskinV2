-- Optional canonical TikTok video URL. Legacy products remain NULL.
IF COL_LENGTH('dbo.productos', 'tiktok_url') IS NULL
  ALTER TABLE dbo.productos ADD tiktok_url NVARCHAR(500) NULL;
GO
