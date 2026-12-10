-- AlterTable
ALTER TABLE "application_checklist_items" ADD COLUMN     "verifiedByMembershipId" UUID;

-- AlterTable
ALTER TABLE "application_documents" ADD COLUMN     "uploadedByMembershipId" UUID;

-- AddForeignKey
ALTER TABLE "application_checklist_items" ADD CONSTRAINT "application_checklist_items_institutionId_receivedDocument_fkey" FOREIGN KEY ("institutionId", "receivedDocumentId") REFERENCES "application_documents"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_checklist_items" ADD CONSTRAINT "application_checklist_items_institutionId_verifiedByMember_fkey" FOREIGN KEY ("institutionId", "verifiedByMembershipId") REFERENCES "institution_memberships"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_documents" ADD CONSTRAINT "application_documents_institutionId_uploadedByMembershipId_fkey" FOREIGN KEY ("institutionId", "uploadedByMembershipId") REFERENCES "institution_memberships"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_reviews" ADD CONSTRAINT "application_reviews_institutionId_assignedToMembershipId_fkey" FOREIGN KEY ("institutionId", "assignedToMembershipId") REFERENCES "institution_memberships"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
