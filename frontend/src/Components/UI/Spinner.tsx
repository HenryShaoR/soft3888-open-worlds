interface SpinnerProps {
    containerClassName?: string;
    spinnerClassName?: string;
}


export default function Spinner({ containerClassName = "h-full w-full", spinnerClassName = "h-4 w-4" }: SpinnerProps) {
    return (
        <div className={`flex items-center justify-center ${containerClassName}`}>
            <div className={`animate-spin rounded-full border-b-2 border-current ${spinnerClassName}`} />
        </div>
    );
}
