import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req, Res, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiConsumes, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Response } from "express";
import { AccessTokenGuard } from "./auth/access-token.guard";
import type { AuthenticatedRequest } from "./auth/auth.types";
import { PermissionGuard } from "./auth/permission.guard";
import { RequirePermissions } from "./auth/permissions";
import { AddDocumentVersionDto, CreateProjectDocumentDto, ReviewDocumentVersionDto } from "./institution-management.dto";
import { ProjectDocumentService } from "./project-document.service";
import { contentDisposition, MAX_DOCUMENT_BYTES, type UploadedFileLike } from "./storage/document-file";

const upload = FileInterceptor("file", { limits: { fileSize: MAX_DOCUMENT_BYTES, files: 1, fields: 5, fieldSize: 8_192 } });

@ApiTags("project documents")
@Controller("institutions/:institutionId/projects/:projectId/documents")
@UseGuards(AccessTokenGuard, PermissionGuard)
export class ProjectDocumentController {
  constructor(private readonly documents: ProjectDocumentService) {}

  @Get()
  @RequirePermissions("projects:read")
  @ApiOperation({ summary: "List a project's documents with their version history" })
  list(@Param("institutionId", ParseUUIDPipe) id: string, @Param("projectId", ParseUUIDPipe) projectId: string, @Req() request: AuthenticatedRequest) {
    return this.documents.listDocuments(id, projectId, request.user!.sub);
  }

  @Post()
  @RequirePermissions("documents:upload")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseInterceptors(upload)
  @ApiConsumes("multipart/form-data")
  @ApiOperation({ summary: "Create a project document with its first version (PDF or DOCX, up to 4 MB)" })
  create(@Param("institutionId", ParseUUIDPipe) id: string, @Param("projectId", ParseUUIDPipe) projectId: string, @Req() request: AuthenticatedRequest, @Body() dto: CreateProjectDocumentDto, @UploadedFile() file: UploadedFileLike | undefined) {
    return this.documents.createDocument(id, projectId, request.user!.sub, dto, file);
  }

  @Post(":documentId/versions")
  @RequirePermissions("documents:upload")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseInterceptors(upload)
  @ApiConsumes("multipart/form-data")
  @ApiOperation({ summary: "Upload a new version of an existing document" })
  addVersion(@Param("institutionId", ParseUUIDPipe) id: string, @Param("projectId", ParseUUIDPipe) projectId: string, @Param("documentId", ParseUUIDPipe) documentId: string, @Req() request: AuthenticatedRequest, @Body() dto: AddDocumentVersionDto, @UploadedFile() file: UploadedFileLike | undefined) {
    return this.documents.addVersion(id, projectId, documentId, request.user!.sub, dto, file);
  }

  @Patch(":documentId/versions/:versionId/review")
  @RequirePermissions("documents:review")
  @ApiOperation({ summary: "Approve the latest version or request changes" })
  review(@Param("institutionId", ParseUUIDPipe) id: string, @Param("projectId", ParseUUIDPipe) projectId: string, @Param("documentId", ParseUUIDPipe) documentId: string, @Param("versionId", ParseUUIDPipe) versionId: string, @Req() request: AuthenticatedRequest, @Body() dto: ReviewDocumentVersionDto) {
    return this.documents.reviewVersion(id, projectId, documentId, versionId, request.user!.sub, dto);
  }

  @Get(":documentId/versions/:versionId/download")
  @RequirePermissions("projects:read")
  @ApiOperation({ summary: "Download a document version as an attachment" })
  async download(@Param("institutionId", ParseUUIDPipe) id: string, @Param("projectId", ParseUUIDPipe) projectId: string, @Param("documentId", ParseUUIDPipe) documentId: string, @Param("versionId", ParseUUIDPipe) versionId: string, @Req() request: AuthenticatedRequest, @Res() response: Response) {
    const file = await this.documents.download(id, projectId, documentId, versionId, request.user!.sub);
    response.set({ "Content-Type": file.contentType, "Content-Length": String(file.body.length), "Content-Disposition": contentDisposition(file.fileName), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
    response.send(file.body);
  }
}
