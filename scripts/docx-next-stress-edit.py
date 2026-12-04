"""Edit one synthetic marker in an actual Writer process and save a fresh DOCX."""
import ctypes
import os
from pathlib import Path
import sys
import tempfile


class KitClass(ctypes.Structure):
    _fields_ = [("nSize", ctypes.c_size_t), ("destroy", ctypes.c_void_p)]


class Kit(ctypes.Structure):
    _fields_ = [("pClass", ctypes.POINTER(KitClass))]


def edit(source, output, before, after):
    import uno
    from com.sun.star.beans import PropertyValue
    from com.sun.star.document.MacroExecMode import NEVER_EXECUTE
    from com.sun.star.document.UpdateDocMode import NO_UPDATE

    context = uno.getComponentContext()
    desktop = context.ServiceManager.createInstanceWithContext("com.sun.star.frame.Desktop", context)
    doc = desktop.loadComponentFromURL(Path(source).resolve().as_uri(), "_blank", 0, (
        PropertyValue("Hidden", 0, True, 0),
        PropertyValue("MacroExecutionMode", 0, NEVER_EXECUTE, 0),
        PropertyValue("UpdateDocMode", 0, NO_UPDATE, 0),
    ))
    try:
        assert doc and not doc.isReadonly(), "Writer did not open an editable document"
        search = doc.createSearchDescriptor()
        search.SearchString = before
        search.SearchCaseSensitive = True
        matches = doc.findAll(search)
        assert matches.getCount() == 1, "Expected exactly one editable stress marker"
        # Replace only the differing prefix, preserving the rest of the run and its owner.
        old_word, new_word = before.split(" ", 1)[0], after.split(" ", 1)[0]
        assert before[len(old_word):] == after[len(new_word):]
        hit = matches.getByIndex(0)
        cursor = hit.getText().createTextCursorByRange(hit.getStart())
        assert cursor.goRight(len(old_word), True) and cursor.String == old_word
        cursor.String = new_word
        assert doc.isModified()
        search.SearchString = after
        assert doc.findAll(search).getCount() == 1, "Edited marker missing before save"
        doc.storeAsURL(Path(output).resolve().as_uri(), (
            PropertyValue("FilterName", 0, "Office Open XML Text", 0),
        ))
    finally:
        if doc:
            doc.close(True)


def run(program, source, output, before, after):
    assert not Path(output).exists(), "Refusing to overwrite the saved DOCX"
    program = Path(program).resolve()
    library = ctypes.CDLL(str(program / "libmergedlo.so"), mode=ctypes.RTLD_GLOBAL)
    hook = library.libreofficekit_hook_2
    hook.argtypes = [ctypes.c_char_p, ctypes.c_char_p]
    hook.restype = ctypes.POINTER(Kit)
    with tempfile.TemporaryDirectory(prefix="cvcc-stress-writer-") as tmp:
        kit = hook(os.fsencode(program), Path(tmp).as_uri().encode())
        assert kit, "Could not initialise the in-process Writer"
        try:
            edit(source, output, before, after)
            assert Path(output).is_file(), "Writer did not save the edited file"
        finally:
            ctypes.CFUNCTYPE(None, ctypes.POINTER(Kit))(kit.contents.pClass.contents.destroy)(kit)


if __name__ == "__main__":
    run(*sys.argv[1:])
