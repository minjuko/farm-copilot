import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { getSessionDetails } from "../../../apis/crop";
import { getServiceErrorMessage } from "../../../apis/error";
import { normalizePredictionResult } from "./predictionFlow";
import { useLoading } from "../../../LoadingContext";

export default function useSessionDetails(sessionId) {
  const location = useLocation();
  const navigate = useNavigate();
  const { setIsLoading, isLoading } = useLoading();
  const [sessionDetails, setSessionDetails] = useState(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [isFetching, setIsFetching] = useState(true);
  const requestIdRef = useRef(0);
  const resolvedSessionId = sessionId || location.state?.session_id;

  const load = useCallback(async () => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    if (!resolvedSessionId) {
      setErrorMessage("세션 ID가 없습니다. 목록에서 다시 선택해주세요.");
      setSessionDetails(null);
      setIsFetching(false);
      return;
    }
    setIsFetching(true);
    setErrorMessage("");
    setSessionDetails(null);
    try {
      setIsLoading(true);
      const response = await getSessionDetails(resolvedSessionId);
      const normalizedDetails = normalizePredictionResult(response.data);
      if (requestIdRef.current !== requestId) return;
      if (normalizedDetails.results.length === 0) {
        setErrorMessage("표시할 예측 결과가 없습니다.");
        return;
      }
      setSessionDetails(normalizedDetails);
    } catch (error) {
      if (requestIdRef.current === requestId) {
        if (error.response?.status === 401) navigate("/login");
        else setErrorMessage(getServiceErrorMessage(error, "세션 상세 정보를 불러오지 못했습니다."));
      }
    } finally {
      // setIsLoading is a counter-backed compatibility API; balance every request,
      // while only the latest request may update this screen's local state.
      setIsLoading(false);
      if (requestIdRef.current === requestId) setIsFetching(false);
    }
  }, [navigate, resolvedSessionId, setIsLoading]);

  useEffect(() => {
    load();
    return () => { requestIdRef.current += 1; };
  }, [load]);

  return { sessionDetails, errorMessage, isFetching, isLoading };
}
