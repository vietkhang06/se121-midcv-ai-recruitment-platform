package com.platform.recruitment;

import com.platform.recruitment.candidate.CandidateProfile;
import com.platform.recruitment.candidate.CandidateProfileRepository;
import com.platform.recruitment.common.UnauthorizedAccessException;
import com.platform.recruitment.cv.*;
import com.platform.recruitment.user.Role;
import com.platform.recruitment.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class CVOwnershipTest {

    @Mock
    private CVRepository cvRepository;

    @Mock
    private CVVersionRepository cvVersionRepository;

    @Mock
    private CVSectionRepository cvSectionRepository;

    @Mock
    private CandidateProfileRepository candidateProfileRepository;

    @Mock
    private com.platform.recruitment.document.Documents documents;

    @Mock
    private com.platform.recruitment.cv.TextReader textReader;

    @Mock
    private org.springframework.jdbc.core.JdbcTemplate jdbcTemplate;

    @InjectMocks
    private CVService cvService;

    private User candidateUserA;
    private CandidateProfile profileA;
    private CandidateProfile profileB;
    private CV cvOfCandidateB;

    @BeforeEach
    void setUp() {
        candidateUserA = User.builder()
                .email("candidateA@example.com")
                .passwordHash("hashed")
                .role(Role.CANDIDATE)
                .build();
        candidateUserA.setId(UUID.randomUUID());

        profileA = CandidateProfile.builder()
                .user(candidateUserA)
                .fullName("Candidate A")
                .build();
        profileA.setId(UUID.randomUUID());

        User candidateUserB = User.builder()
                .email("candidateB@example.com")
                .passwordHash("hashed")
                .role(Role.CANDIDATE)
                .build();
        candidateUserB.setId(UUID.randomUUID());

        profileB = CandidateProfile.builder()
                .user(candidateUserB)
                .fullName("Candidate B")
                .build();
        profileB.setId(UUID.randomUUID());

        cvOfCandidateB = CV.builder()
                .candidate(profileB)
                .title("Candidate B's Secret CV")
                .creationPath(CVCreationPath.BUILDER)
                .rawText("Private CV text of Candidate B")
                .build();
        cvOfCandidateB.setId(UUID.randomUUID());
    }

    @Test
    void testGetCVById_CandidateAAccessingCandidateBCV_ThrowsUnauthorizedException() {
        when(candidateProfileRepository.findByUserId(candidateUserA.getId())).thenReturn(Optional.of(profileA));
        when(cvRepository.findById(cvOfCandidateB.getId())).thenReturn(Optional.of(cvOfCandidateB));

        UnauthorizedAccessException ex = assertThrows(UnauthorizedAccessException.class, () -> {
            cvService.getCVById(candidateUserA, cvOfCandidateB.getId());
        });

        assertTrue(ex.getMessage().contains("Candidate does not own this CV"));
    }

    @Test
    void testGetCVReview_CandidateAAccessingCandidateBCV_ThrowsUnauthorizedException() {
        when(candidateProfileRepository.findByUserId(candidateUserA.getId())).thenReturn(Optional.of(profileA));
        when(cvRepository.findById(cvOfCandidateB.getId())).thenReturn(Optional.of(cvOfCandidateB));

        UnauthorizedAccessException ex = assertThrows(UnauthorizedAccessException.class, () -> {
            cvService.getCVReview(candidateUserA, cvOfCandidateB.getId());
        });

        assertTrue(ex.getMessage().contains("Candidate does not own this CV"));
    }

    @Test
    void testDownloadCV_CandidateAAccessingCandidateBCV_ThrowsUnauthorizedException() {
        when(candidateProfileRepository.findByUserId(candidateUserA.getId())).thenReturn(Optional.of(profileA));
        when(cvRepository.findById(cvOfCandidateB.getId())).thenReturn(Optional.of(cvOfCandidateB));

        UnauthorizedAccessException ex = assertThrows(UnauthorizedAccessException.class, () -> {
            cvService.downloadCV(candidateUserA, cvOfCandidateB.getId(), "raw");
        });

        assertTrue(ex.getMessage().contains("Candidate does not own this CV"));
    }

    @Test
    void testRetryCVExtraction_CandidateAAccessingCandidateBCV_ThrowsUnauthorizedException() {
        when(candidateProfileRepository.findByUserId(candidateUserA.getId())).thenReturn(Optional.of(profileA));
        when(cvRepository.findByIdForUpdate(cvOfCandidateB.getId())).thenReturn(Optional.of(cvOfCandidateB));

        UnauthorizedAccessException ex = assertThrows(UnauthorizedAccessException.class, () -> {
            cvService.retryCVExtraction(candidateUserA, cvOfCandidateB.getId());
        });

        assertTrue(ex.getMessage().contains("Candidate does not own this CV"));
    }

    @Test
    void retryCannotRewriteConfirmedCandidateVersion() {
        var cv=CV.builder().candidate(profileA).status("CONFIRMED").build();
        cv.setId(UUID.randomUUID());
        when(candidateProfileRepository.findByUserId(candidateUserA.getId())).thenReturn(Optional.of(profileA));
        when(cvRepository.findByIdForUpdate(cv.getId())).thenReturn(Optional.of(cv));
        var error=assertThrows(com.platform.recruitment.common.CustomException.class,
            ()->cvService.retryCVExtraction(candidateUserA,cv.getId()));
        assertEquals(com.platform.recruitment.common.ErrorCode.INVALID_STATE_TRANSITION,error.getErrorCode());
        verify(cvRepository,never()).save(any());
        verify(cvVersionRepository,never()).save(any());
        verifyNoInteractions(textReader);
    }

    @Test
    void reviewKeepsCanonicalVersionOcrMetadataAndActiveProcessingState() {
        var cv=CV.builder().candidate(profileA).status("DRAFT").build();cv.setId(UUID.randomUUID());
        var version=CVVersion.builder().cv(cv).status("DRAFT").versionNumber(2)
            .structuredJsonContent("{\"summary\":{\"content\":\"Edited by candidate\"}}")
            .rawStructuredContent("{\"ocr_corrections\":{\"status\":\"APPLIED\",\"applied_count\":1,\"human_review_required\":true,\"suggestions\":[{\"original\":\"Javo\",\"corrected\":\"Java\"}]}}")
            .build();version.setId(UUID.randomUUID());
        when(candidateProfileRepository.findByUserId(candidateUserA.getId())).thenReturn(Optional.of(profileA));
        when(cvRepository.findById(cv.getId())).thenReturn(Optional.of(cv));
        when(cvVersionRepository.findByCvIdOrderByVersionNumberDesc(cv.getId())).thenReturn(java.util.List.of(version));
        for(String state:java.util.List.of("DRAFT","CONFIRMED","PROCESSING","FAILED")) {
            cv.setStatus(state);version.setStatus(state.equals("CONFIRMED")?"CONFIRMED":"DRAFT");
            var review=cvService.getCVReview(candidateUserA,cv.getId());
            assertEquals(state.equals("DRAFT")?"READY":state,review.getStatus());
            assertEquals(version.getId(),review.getVersionId());
            assertEquals(java.util.Map.of("content","Edited by candidate"),review.getStructured().get("summary"));
            assertEquals("APPLIED",review.getOcrCorrectionStatus());
            assertEquals(1,review.getOcrAppliedCount());
            assertTrue(review.getOcrHumanReviewRequired());
            assertEquals("Java",review.getOcrCorrections().getFirst().get("corrected"));
        }
        verify(cvVersionRepository,times(4)).findByCvIdOrderByVersionNumberDesc(cv.getId());
    }
}
